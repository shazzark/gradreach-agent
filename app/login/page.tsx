import { GoogleButton, GoogleNotice } from '../../src/web/google-signin.tsx';
import { AccountPage } from '../../src/web/account-form.tsx';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <AccountPage kind="login" notice={<GoogleNotice error={error}/>}>
    <GoogleButton/>
  </AccountPage>;
}
