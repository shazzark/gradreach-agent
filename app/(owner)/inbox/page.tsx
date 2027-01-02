import { requireAdmin } from '../../../src/web/admin-access.ts';
import { createHash } from 'node:crypto';
import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { requireOwner } from '../../../src/web/owner-data.ts';
import { webRepositories } from '../../../src/web/web-repositories.ts';
import { loadMatchFeed } from '../../../src/web/journey-model.ts';
import { dueSoon, inbox, topics } from '../../../src/infrastructure/inbox.ts';
import { usageOwner } from '../../../src/infrastructure/usage.ts';
import { ui } from '../../../src/web/ui-classes.ts';

export const metadata = { title: 'Inbox and support' };

async function context() {
  const { user } = await requireOwner();
  if (usageOwner(user.id)) await requireAdmin();
  const { client, repositories } = await webRepositories(user.id);
  return { store: inbox(client.db(process.env.MONGODB_DATABASE || undefined), user.id), repositories, owner: usageOwner(user.id) };
}

async function change(form: FormData) {
  'use server';
  const { store } = await context();
  await store.change(String(form.get('operation')), String(form.get('value')));
  revalidatePath('/inbox');
}

function control(operation: string, value: string, label: string) {
  return <form action={change}>
    <input type="hidden" name="operation" value={operation}/>
    <button className={ui.secondaryButton} name="value" value={value}>{label}</button>
  </form>;
}

export default async function Inbox() {
  const { store, repositories, owner } = await context();
  const { mine, queue, read, reminders } = await store.load();
  const feed = reminders ? await loadMatchFeed(repositories) : null;
  const alerts: Array<{ id: string; title: string; label: string; date: string; href: string }> = feed ? dueSoon(feed.items, feed.progress, new Date().toISOString().slice(0,10)) : [];
  for (const ticket of mine) {
    const date = (ticket.closed ?? ticket.opened).toISOString().slice(0,10);
    alerts.push({ id: createHash('sha256').update(ticket.reference + (ticket.closed ? 'closed' : 'open')).digest('hex'),
      title: topics[ticket.topic], label: ticket.closed ? 'Case resolved' : 'Support requested', date, href: '#support' });
  }
  const unread = alerts.filter(a => !read.includes(a.id)).length;
  return <main className="py-8">
    <header className="mb-6 flex flex-wrap items-center gap-4">
      <span aria-hidden="true" className="grid size-14 place-items-center rounded-2xl bg-[#ffdfbb] text-[#133d33]">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
          <path d="M3 12 6 4h12l3 8v8H3z"/><path d="M3 12h5a4 4 0 0 0 8 0h5"/>
        </svg>
      </span>
      <div className="min-w-0 flex-1 basis-60">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Inbox &amp; support</h1>
        <p className="mt-1 text-sm text-muted">For live searches, open the bell in the top bar.</p>
      </div>
      <span className="rounded-full bg-green-soft px-4 py-2 text-sm font-semibold text-green-dark">{unread} unread</span>
    </header>
    <div className="grid items-start gap-5 xl:grid-cols-[3fr_2fr]">
      <section className={ui.panel}>
        <div className={ui.cardTopline}>
          <h2 className="text-xl font-semibold">Your updates</h2>
          {control('reminders', reminders ? 'off' : 'on', reminders ? 'Turn reminders off' : 'Turn reminders on')}
        </div>
        <p className="mt-3 text-sm text-muted">{reminders ? 'Personal targets and reviewed deadlines for the next seven days (UTC). Confirm dates with the institution.' : 'Date reminders are off. Support updates will still appear here.'}</p>
        {!alerts.length && <div className="mt-6 rounded-2xl bg-paper px-4 py-10 text-center">
          <p className="mb-4 text-lg font-semibold">No updates yet.</p>
          <Link className={ui.secondaryButton} href="/workspace?view=applications">Review your applications</Link>
        </div>}
        {alerts.map(a => <article key={a.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div className="min-w-0 flex-1 basis-48">
            <p className={ui.eyebrow}>{a.label} · {a.date}</p>
            <Link className="break-words font-semibold hover:underline" href={a.href}>{a.title} ↗</Link>
          </div>
          {read.includes(a.id) ? <span className="text-sm text-muted">Read</span> : control('read', a.id, 'Mark as read')}
        </article>)}
      </section>
      <section className="min-w-0 scroll-mt-24 rounded-3xl bg-green-soft p-5 sm:p-7" id="support">
        <h2 className={ui.sectionTitle}>Request help</h2>
        <p className="mb-4 text-sm text-muted">Send a category and account reference to the site owner. Your documents and messages stay private. Check back here for the case status.</p>
        <form action={change} className={ui.stack}>
          <label className={ui.formLabel}>What happened?
            <select className={ui.input} name="value">{Object.entries(topics).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select>
          </label>
          <button className={ui.primaryButton} name="operation" value="open">Request support</button>
        </form>
        {mine.map(t => <div className="mt-4 rounded-xl bg-white p-3 text-sm" key={t.reference}>
          <p className="font-medium">{topics[t.topic]}</p>
          <p className="text-muted">{t.closed ? 'Resolved' : 'Open'} · #{t.reference.slice(0,8)}</p>
        </div>)}
      </section>
    </div>
    {owner && <section className={ui.panel + ' mt-5'}>
      <h2 className={ui.sectionTitle}>Support queue · oldest first</h2>
      {!queue.length && <p>No open requests.</p>}
      {queue.map(t => <article key={t.reference} className="my-4 break-all">
        <strong>{topics[t.topic]} · #{t.reference.slice(0,8)}</strong>
        <p>{t.opened.toISOString().slice(0,10)} · Account {t.account}</p>
        {control('resolve', t.reference, 'Resolve case')}
      </article>)}
    </section>}
  </main>;
}
