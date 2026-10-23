import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import * as dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
if (!process.env.FIREBASE_PROJECT_ID && !process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
  dotenv.config({ path: '.env.production' });
}

const serviceAccount = {
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.replace(/^"|"$/g, ''),
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL?.replace(/^"|"$/g, ''),
  privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/^"|"$/g, '')?.replace(/\\n/g, "\n"),
};

if (!getApps().length) {
  initializeApp({ credential: cert(serviceAccount) });
}

const auth = getAuth();
const db = getFirestore();

const QA_EMAIL = 'qa.admin@mysccg.de';
const QA_PASSWORD = 'Portal1!';
const QA_DISPLAY_NAME = 'QA Admin';

async function fixAccount() {
  console.log(`🔧 Fixing Firebase Auth account for ${QA_EMAIL}...`);

  let uid;
  try {
    const existing = await auth.getUserByEmail(QA_EMAIL);
    uid = existing.uid;
    console.log(`✅ Account exists (UID: ${uid}), resetting password...`);
    await auth.updateUser(uid, {
      password: QA_PASSWORD,
      displayName: QA_DISPLAY_NAME,
      emailVerified: true,
    });
    console.log('✅ Password reset to Portal1!');
  } catch (err) {
    if (err.code === 'auth/user-not-found') {
      console.log('⚠️  Account not found — creating...');
      const newUser = await auth.createUser({
        email: QA_EMAIL,
        password: QA_PASSWORD,
        displayName: QA_DISPLAY_NAME,
        emailVerified: true,
      });
      uid = newUser.uid;
      console.log(`✅ Created Firebase Auth account (UID: ${uid})`);
    } else {
      throw err;
    }
  }

  const userRef = db.collection('users').doc(uid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    await userRef.set({
      uid,
      email: QA_EMAIL,
      displayName: QA_DISPLAY_NAME,
      role: 'admin',
      primaryConsole: 'admin',
      createdAt: new Date().toISOString(),
    });
    console.log('✅ Firestore user doc created with role=admin');
  } else {
    const data = userSnap.data();
    console.log(`ℹ️  Firestore doc already exists: role=${data.role}`);
    if (data.role !== 'admin') {
      await userRef.update({ role: 'admin', primaryConsole: 'admin' });
      console.log('✅ Firestore role corrected to admin');
    }
  }

  console.log(`\n🎉 ${QA_EMAIL} is ready — password: ${QA_PASSWORD}`);
}

fixAccount().catch(err => { console.error('❌', err.message); process.exit(1); });
