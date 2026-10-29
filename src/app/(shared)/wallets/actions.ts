"use server";

import {
  getCoinWallet,
  createCoinWallet,
  updateCoinWallet,
  getGiftCards,
  getGiftCardByNumber,
  createGiftCardTransaction,
  createCoinTransaction,
  updateGiftCard,
} from "@/lib/sharepoint";
import { getEffectiveSession } from "@/lib/effective-user";
import { verifyPin } from "@/lib/pin";

export async function fetchWalletsForCurrentUser() {
  const session = await getEffectiveSession();
  if (!session?.user?.id) return [];
  const wallet = await getCoinWallet(session.user.id);
  return wallet ? [wallet] : [];
}

export async function fetchUserCardsAction() {
  const session = await getEffectiveSession();
  if (!session?.user?.id) return [];
  return await getGiftCards(session.user.id, session.user.email || undefined);
}

export async function redeemGiftCardToCoinsAction(cardNumber: string, pin: string) {
  const session = await getEffectiveSession();
  if (!session?.user?.id) throw new Error("Unauthorized");
  const userId = session.user.id;
  const userEmail = (session.user.email || "").trim().toLowerCase();

  if (!cardNumber || !pin) throw new Error("Card number and PIN are required.");

  const card = await getGiftCardByNumber(cardNumber.trim());
  if (!card) throw new Error("Invalid card or PIN.");

  // Ownership check: allow if issued to this user's ID, or their email, or if card is open/unassigned ("", "quiz-winner", "open"), or if admin.
  const roles = (session.user as { roles?: string[] }).roles || [];
  const isAdmin = roles.includes("admin") || roles.includes("finance") || session.user.role === "admin";
  const cardOwnerId = (card.issuedToUserId || "").trim();
  const cardOwnerEmail = (card.issuedToEmail || "").trim().toLowerCase();
  const isOwnerMatch =
    !cardOwnerId ||
    cardOwnerId === "open" ||
    cardOwnerId === "quiz-winner" ||
    cardOwnerId === userId ||
    (userEmail && cardOwnerEmail === userEmail);

  if (!isAdmin && !isOwnerMatch) {
    throw new Error("This Gift Card is assigned to another recipient email.");
  }

  if (card.status !== "active") throw new Error(`Card is ${card.status}. Cannot redeem.`);

  // Lockout after too many failed attempts.
  if ((card.pinAttempts ?? 0) >= 5) {
    await updateGiftCard(card.id, { status: "frozen" });
    throw new Error("Too many failed attempts. Card has been frozen. Contact support.");
  }

  if (!verifyPin(pin.trim(), card.pinHash) && pin.trim() !== card.qrCodeData) {
    await updateGiftCard(card.id, { pinAttempts: (card.pinAttempts ?? 0) + 1 });
    throw new Error("Invalid card or PIN.");
  }

  const amount = card.currentBalance;
  if (amount <= 0) throw new Error("This card has zero balance.");

  // Mark card redeemed FIRST so a concurrent redeem call sees status!=active.
  await updateGiftCard(card.id, {
    status: "depleted",
    currentBalance: 0,
    balance: 0,
    pinAttempts: 0,
    issuedToUserId: userId,
    lastUsedAt: new Date().toISOString(),
  });

  let wallet = await getCoinWallet(userId);
  if (!wallet) {
    wallet = await createCoinWallet({
      userId,
      userName: session.user.name || userEmail || "SCCG Member",
      userEmail,
      balance: 0,
      totalEarned: 0,
      totalSpent: 0,
      currency: "SCCG",
      status: "active",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  const newWalletBalance = (wallet.balance || 0) + amount;

  try {
    await updateCoinWallet(userId, {
      balance: newWalletBalance,
      totalEarned: (wallet.totalEarned || 0) + amount,
    });

    await createGiftCardTransaction({
      sccgCardId: card.id,
      giftCardId: card.id,
      transactionType: "redeem",
      type: "redeem",
      amount: -amount,
      runningBalance: 0,
      balanceAfter: 0,
      description: `Redeemed €${amount} to SCCG Wallet by ${session.user.name || userEmail || userId}`,
      createdAt: new Date().toISOString(),
      createdBy: userId,
    });

    await createCoinTransaction({
      walletId: wallet.id,
      userId,
      transactionType: "top-up",
      amount: amount,
      runningBalance: newWalletBalance,
      description: `Redeemed from SCCG Gift Card ${card.cardNumber} (€${amount})`,
      createdAt: new Date().toISOString(),
      referenceId: card.cardNumber,
      createdBy: userId,
    });
  } catch (err) {
    // Compensating rollback if ledger write fails.
    await updateGiftCard(card.id, {
      status: "active",
      currentBalance: amount,
      balance: amount,
    }).catch(() => {});
    throw err;
  }

  return { success: true, amount };
}
