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
  return <main className="py-8">
    <p className={ui.eyebrow}>Updates · {alerts.filter(a => !read.includes(a.id)).length} unread</p>
    <h1 className={ui.pageTitle}>Inbox &amp; support</h1>
    <div className="grid items-start gap-5 xl:grid-cols-[3fr_2fr]">
      <section className={ui.panel}>
        <h2 className={ui.sectionTitle}>Your updates</h2>
        <p className="mb-4 text-sm text-muted">Reminders show personal targets and reviewed deadlines due in the next seven days (UTC). Confirm dates with the institution.</p>
        {control('reminders', reminders ? 'off' : 'on', reminders ? 'Turn reminders off' : 'Turn reminders on')}
        {!alerts.length && <p className="mt-6">No updates yet. <Link className="underline" href="/workspace?view=applications">Review your applications</Link></p>}
        {alerts.map(a => <article key={a.id} className="mt-4 grid gap-2 border-t border-line pt-4">
          <p className={ui.eyebrow}>{a.label} · {a.date}</p>
          <Link className="break-words font-semibold underline" href={a.href}>{a.title}</Link>
          {read.includes(a.id) ? <span className="text-sm text-muted">Read</span> : control('read', a.id, 'Mark as read')}
        </article>)}
      </section>
      <section className={ui.panel + ' scroll-mt-24'} id="support">
        <h2 className={ui.sectionTitle}>Request help</h2>
        <p className="mb-4 text-sm text-muted">Send a category and account reference to the site owner. Your documents and messages stay private. Check back here for the case status.</p>
        <form action={change} className={ui.stack}>
          <label className={ui.formLabel}>What happened?
            <select className={ui.input} name="value">{Object.entries(topics).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select>
          </label>
          <button className={ui.primaryButton} name="operation" value="open">Request support</button>
        </form>
        {mine.map(t => <p className="mt-4 text-sm" key={t.reference}>{topics[t.topic]} · {t.closed ? 'Resolved' : 'Open'} · #{t.reference.slice(0,8)}</p>)}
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
