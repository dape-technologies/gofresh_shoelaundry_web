const active = session => !['cancelled', 'collected'].includes(session.status)
const same = (a, b) => String(a) === String(b)
const matches = (text, term) => !term || text.toLowerCase().includes(term.toLowerCase())
const shoeText = shoe => [shoe.reference, shoe.display_name].join(' ')
const phone = value => value.replace(/[^\d+]/g, '').replace(/^0/, '+256').replace(/^256/, '+256')
const stages = ['received', 'cleaning', 'ready_for_collection', 'collected']

function requireValid(condition, message, field = 'form') {
  if (condition) return
  const error = new Error(message)
  error.response = { status: 422, data: { message, errors: { [field]: [message] } } }
  throw error
}

function find(items, id) {
  const item = items.find(row => same(row.id, id))
  requireValid(item, 'This record is unavailable on this device. Reconnect to load it.')
  return item
}

export function readLocal(db, path, params = {}) {
  const { clients, orders, tags, metrics } = db
  const [, resource, id] = path.split('/')
  const sessions = orders.flatMap(order => order.cleaning_sessions.filter(active)
    .map(session => ({ ...session, order })))
  if (resource === 'tags') return { data: tags.filter(tag => !sessions.some(s => same(s.tag_id, tag.id))) }
  if (resource === 'dashboard') {
    const counts = Object.fromEntries(stages.map(stage => [stage, sessions.filter(s => s.status === stage).length]))
    return {
      active_sessions: sessions, pipeline_counts: counts, recent_orders: orders.slice(0, 6),
      cancelled_orders: orders.filter(order => order.status === 'cancelled'),
      metrics: { ...metrics, active_orders: sessions.length },
    }
  }
  if (resource === 'orders') {
    if (id) return find(orders, id)
    return { data: orders.filter(order => {
      if (params.scope === 'active' && !order.cleaning_sessions.some(active)) return false
      if (['collected', 'cancelled'].includes(params.scope) && order.status !== params.scope) return false
      if (params.status && !order.cleaning_sessions.some(s => s.status === params.status)) return false
      return matches([order.reference, order.client_name, order.notification_phone,
        ...order.cleaning_sessions.map(s => shoeText(s.shoe))].join(' '), params.search)
    }) }
  }
  if (resource === 'clients') {
    if (id) {
      const client = find(clients, id)
      return { ...client, active_sessions: sessions.filter(s => same(s.order.client_id, id)),
        order_history: { data: orders.filter(o => same(o.client_id, id)), current_page: 1, last_page: 1 } }
    }
    return { data: clients.filter(c => matches(c.name, params.client_name) &&
      matches([c.name, c.phone, c.email, ...c.shoes.map(shoeText)].join(' '), params.search))
      .map(c => ({ ...c, shoes_count: c.shoes.length, shoes: c.shoes.filter(s =>
        matches(shoeText(s), params.shoe_name) && (!params.date || orders.some(o =>
          o.received_at.startsWith(params.date) && o.cleaning_sessions.some(item => item.shoe_id === s.id)))) })) }
  }
}

function shoeFields(fields) {
  const shoe = {}
  for (const key of ['color', 'brand', 'model', 'shoe_type', 'size']) {
    shoe[key] = fields[key] ?? fields['shoe[' + key + ']'] ?? fields['sessions[0][shoe][' + key + ']'] ?? ''
  }
  requireValid(shoe.shoe_type.trim(), 'Enter the footwear type.')
  shoe.display_name = [shoe.color, shoe.brand, shoe.model, shoe.shoe_type].filter(Boolean).join(' ')
  return shoe
}

function recordPayment(order, amount, method, reference, op, user) {
  requireValid(order.status !== 'cancelled' && Number.isInteger(amount) && amount > 0 && amount <= order.balance,
    'Check the payment against the remaining balance.', 'amount')
  const payment = { id: op.id, amount, method, reference, recorder: user, paid_at: op.time }
  order.payments.push(payment)
  order.amount_paid += amount
  order.balance -= amount
  return payment
}

export function applyLocal(db, op, user) {
  const { orders, clients, metrics } = db
  const [, resource, id] = op.path.split('/')
  const fields = op.form ? Object.fromEntries(op.body) : op.body
  const localId = prefix => prefix + '-' + op.id
  const reference = 'POS-' + op.id.slice(0, 8).toUpperCase()
  const newShoe = () => ({ ...shoeFields(fields), id: localId('shoe'), reference: reference + '-S', cleaning_sessions_count: 0 })
  if (resource === 'clients') {
    const number = phone(fields.phone)
    requireValid(!clients.some(c => !same(c.id, id) && phone(c.phone) === number), 'That phone number is already registered.', 'phone')
    const details = { name: fields.name, phone: number, email: fields.email, notes: fields.notes }
    if (id) return Object.assign(find(clients, id), details)
    const client = { ...details, id: localId('client'), shoes: [newShoe()] }
    clients.unshift(client)
    metrics.month_clients++
    return client
  }
  if (resource === 'shoes') {
    const shoe = find(clients.flatMap(c => c.shoes), id)
    return Object.assign(shoe, shoeFields(fields))
  }
  if (resource === 'cleaning-sessions') {
    const session = find(orders.flatMap(o => o.cleaning_sessions), id)
    const order = find(orders, session.order_id)
    const { status, expected_status, notes } = fields
    const allowed = { received: ['cleaning', 'cancelled'], cleaning: ['received', 'ready_for_collection'], ready_for_collection: ['cleaning', 'collected'] }
    requireValid(session.status === expected_status && allowed[expected_status]?.includes(status), 'Refresh the care board before moving this pair.', 'status')
    requireValid(status !== 'collected' || order.balance === 0, 'Pay the balance before collection.', 'status')
    requireValid(status !== 'cancelled' || notes?.trim(), 'Enter a reason for cancellation.', 'status')
    session.status = status
    session.status_history.unshift({ from_status: expected_status, to_status: status, notes, changer: user })
    order.status = stages.find(stage => order.cleaning_sessions.some(s => s.status === stage)) || 'cancelled'
    if (order.status === 'collected') order.collected_at = op.time
    if (order.status === 'cancelled') {
      metrics.month_revenue -= order.amount_paid
      metrics.outstanding -= order.balance
    }
    return session
  }
  if (id) {
    const payment = recordPayment(find(orders, id), Number(fields.amount), fields.method, fields.reference, op, user)
    metrics.month_revenue += payment.amount
    metrics.outstanding -= payment.amount
    return payment
  }
  const client = find(clients, fields.client_id)
  requireValid(client.email, 'Add a client email before creating an order.')
  const tag = find(readLocal(db, '/tags/available').data, fields['sessions[0][tag_id]'])
  const shoeId = fields['sessions[0][shoe_id]']
  const shoe = shoeId ? find(client.shoes, shoeId) : newShoe()
  requireValid(!orders.some(o => o.cleaning_sessions.some(s => active(s) && same(s.shoe_id, shoe.id))), 'This pair is already in care.')
  const subtotal = Number(fields['sessions[0][unit_price]'])
  const discount = Number(fields.discount || 0)
  const total = subtotal - discount
  requireValid([subtotal, discount, total].every(n => Number.isInteger(n) && n >= 0), 'Check the price and discount.')
  const session = {
    id: localId('session'), order_id: localId('order'), status: 'received', received_at: op.time,
    shoe_id: shoe.id, shoe, tag_id: tag.id, tag, service: fields['sessions[0][service]'], unit_price: subtotal,
    photos: [], status_history: [], notifications: [],
  }
  const order = {
    id: session.order_id, reference, client_id: client.id, client, client_name: client.name,
    notification_phone: client.phone, notification_email: client.email, creator: user,
    status: 'received', received_at: op.time, due_at: fields.due_at, cleaning_sessions: [session],
    subtotal, discount, total, amount_paid: 0, balance: total, payments: [],
  }
  const deposit = Number(fields.deposit || 0)
  if (deposit) recordPayment(order, deposit, fields.payment_method || 'cash', '', op, user)
  if (!shoeId) client.shoes.push(shoe)
  shoe.cleaning_sessions_count++
  shoe.last_service_at = op.time
  orders.unshift(order)
  metrics.month_orders++
  metrics.today_orders++
  metrics.month_revenue += deposit
  metrics.outstanding += order.balance
  return order
}
