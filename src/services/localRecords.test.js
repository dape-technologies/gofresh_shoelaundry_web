import { describe, expect, it } from 'vitest'
import { applyLocal, readLocal } from './localRecords'

function workspace() {
  const user = { id: 5, name: 'Staff' }
  const db = { orders: [], clients: [], tags: [{ id: 7, label: 'Tag 07' }],
    metrics: { month_clients: 0, month_orders: 0, today_orders: 0, outstanding: 0, month_revenue: 0 } }
  const save = (path, input, form = false) => applyLocal(db, {
    id: crypto.randomUUID(), path, body: form ? Object.entries(input) : input, form, time: new Date().toISOString(),
  }, user)
  const client = save('/clients', { name: 'Amina', phone: '0700000000', email: 'amina@example.org', 'shoe[shoe_type]': 'Boots' }, true)
  const intake = {
    client_id: client.id, 'sessions[0][shoe_id]': client.shoes[0].id, 'sessions[0][tag_id]': '7',
    'sessions[0][unit_price]': '30000', 'sessions[0][service]': 'Standard wash', deposit: '10000', discount: '5000',
  }
  const order = save('/orders', intake, true)
  const move = (expected_status, status) => save('/cleaning-sessions/' + order.cleaning_sessions[0].id + '/status', { expected_status, status })
  return { db, client, order, move, save, intake }
}

describe('offline worker records', () => {
  it('keeps local references searchable, reserves physical tags and prevents duplicate intake', () => {
    const { db, order, client, save, intake } = workspace()
    expect(readLocal(db, '/clients', { search: 'Boots' }).data[0].phone).toBe('+256700000000')
    expect(readLocal(db, '/clients/' + client.id).active_sessions).toHaveLength(1)
    expect(readLocal(db, '/orders', { search: order.reference }).data[0].balance).toBe(15000)
    expect(readLocal(db, '/tags/available').data).toHaveLength(0)
    expect(() => save('/orders', intake, true)).toThrow()
    expect(() => save('/clients', { phone: '+256700000000' }, true)).toThrow(/already registered/)
  })

  it('enforces progress and payment rules and releases tags on collection', () => {
    const { db, order, move, save } = workspace()
    move('received', 'cleaning')
    expect(() => move('received', 'cleaning')).toThrow()
    move('cleaning', 'ready_for_collection')
    expect(() => move('ready_for_collection', 'collected')).toThrow(/balance/)
    const pay = amount => save('/orders/' + order.id + '/payments', { amount, method: 'cash' })
    expect(() => pay(16000)).toThrow()
    pay(15000)
    move('ready_for_collection', 'collected')
    expect(readLocal(db, '/dashboard').active_sessions).toHaveLength(0)
    expect(readLocal(db, '/tags/available').data).toHaveLength(1)
    expect(order.payments).toHaveLength(2)
    expect(order.status).toBe('collected')
    expect(order.balance).toBe(0)
  })
})
