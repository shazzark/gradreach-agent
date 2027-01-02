import { GoogleButton } from '../../src/web/google-signin.tsx';
import { AccountPage } from '../../src/web/account-form.tsx';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <AccountPage kind="login"><GoogleButton failed={Boolean((await searchParams).error)}/></AccountPage>;
}
