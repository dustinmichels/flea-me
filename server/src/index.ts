import { Hono } from 'hono'
import { db } from './db'
import { items } from './db/schema'

const app = new Hono().basePath('/api')

app.get('/items', async (c) => c.json(await db.select().from(items)))

app.post('/items', async (c) => {
  const { name } = await c.req.json<{ name?: unknown }>()
  if (typeof name !== 'string' || !name.trim()) return c.json({ error: 'name required' }, 400)
  const [row] = await db.insert(items).values({ name: name.trim() }).returning()
  return c.json(row, 201)
})

export default app
