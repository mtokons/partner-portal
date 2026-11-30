/** Password rules shared by the change-password form and its server action. */
export const PASSWORD_MIN_LENGTH = 8;

export function checkNewPassword(newPassword: string, currentPassword = ""): string | null {
  if (newPassword.length < PASSWORD_MIN_LENGTH) return `New password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (newPassword.length > 128) return "New password is too long.";
  if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return "New password must contain at least one letter and one number.";
  }
  if (currentPassword && newPassword === currentPassword) return "New password must be different from your current password.";
  return null;
}
