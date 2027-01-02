import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import type { AssistantReply } from '../web/assistant.ts';

export type ChatTurn = AssistantReply & {
  question: string;
  mode: 'local' | 'gemini' | 'web' | 'deepseek' | 'deepseek_web';
  sources: { url: string; title: string }[];
};

type Thread = {
  _id: { userId: string; id: string };
  title: string;
  updated: Date;
  turns: ChatTurn[];
};

export function conversations(db: Db, userId: string) {
  if (!userId.trim()) throw new Error('Missing account');
  const threads = db.collection<Thread>('chat_threads');
  const key = (id: string) => ({ userId, id });
  return {
    async list() {
      const rows = await threads.find({ '_id.userId': userId }, { projection: { title: 1 } })
        .sort({ updated: -1 }).toArray();
      return rows.map(row => ({ id: row._id.id, title: row.title }));
    },
    async load(id: string) {
      return (await threads.findOne({ _id: key(id) }))?.turns;
    },
    async append(id: string | undefined, turn: ChatTurn) {
      const updated = new Date();
      if (!id) {
        const _id = key(randomUUID());
        await threads.insertOne({ _id, title: Array.from(turn.question.replace(/\s+/g, ' ')).slice(0, 72).join(''), updated, turns: [turn] });
        return _id.id;
      }
      // A response in flight must never recreate a deleted conversation.
      const result = await threads.updateOne({ _id: key(id) }, { $push: { turns: turn }, $set: { updated } });
      if (!result.matchedCount) throw new Error('Conversation unavailable');
      return id;
    },
    async remove(id: string) {
      return (await threads.deleteOne({ _id: key(id) })).deletedCount === 1;
    },
  };
}
