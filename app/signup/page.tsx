import { GoogleButton, GoogleNotice } from '../../src/web/google-signin.tsx';
import { AccountPage } from '../../src/web/account-form.tsx';

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <AccountPage kind="signup" notice={<GoogleNotice error={error}/>}>
    <GoogleButton signup/>
  </AccountPage>;
}
