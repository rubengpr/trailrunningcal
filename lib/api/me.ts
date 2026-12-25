export async function hasAdminAccess(): Promise<boolean> {
  const response = await fetch('/api/me', { credentials: 'include' });
  if (!response.ok) throw new Error('Failed to check admin access');

  const result = await response.json();
  if (result?.success !== true || typeof result.data?.isAdmin !== 'boolean') {
    throw new Error('Invalid admin access response');
  }
  return result.data.isAdmin;
}
