import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import OrderReceiptPage from './OrderReceiptPage.vue'
import { api } from '../services/api'

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '42' } }) }))
vi.mock('../services/api', () => ({ api: { get: vi.fn() } }))

async function load(overrides = {}) {
  api.get.mockResolvedValueOnce({ data: {
    reference: 'GF-42', status: 'received', creator: { name: 'Daniel' },
    client_name: 'Amina', subtotal: 60000, discount: 5000, total: 55000,
    amount_paid: 0, balance: 55000, payments: [],
    cleaning_sessions: [1, 2].map(id => ({
      id, shoe: { display_name: 'Sneakers', reference: 'SH-' + id },
      tag: { label: 'A-0' + id }, service: 'Deep clean', unit_price: 30000,
    })),
    ...overrides,
  } })
  const page = mount(OrderReceiptPage, { global: { stubs: { RouterLink: true } } })
  await flushPromises()
  return page
}

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks() })

it('defaults to thermal, supports A4, and reprints without creating another order', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  const page = await load()
  const slip = page.get('.slip').text()
  expect(slip).toContain('A-01')
  expect(slip).toContain('A-02')
  expect(slip).toContain('No payment recorded')
  expect(slip).toContain('BalanceUGX 55,000')
  await page.get('.button-primary').trigger('click')
  await page.get('[aria-pressed="false"]').trigger('click')
  expect(page.find('.slip').exists()).toBe(false)
  expect(page.get('.receipt').text()).toContain('GF-42')
  await page.get('.button-primary').trigger('click')
  expect(print).toHaveBeenCalledTimes(2)
  expect(api.get).toHaveBeenCalledTimes(1)
})

it.each([25000, 0])('prints payment references and balance %i', async balance => {
  const page = await load({
    amount_paid: 55000 - balance, balance,
    payments: [10000, 45000 - balance].map((amount, id) => ({
      id, amount, method: 'mobile_money', reference: 'REF-' + id,
    })),
  })
  expect(page.text()).toContain('REF-0')
  expect(page.text()).toContain('REF-1')
  expect(page.text()).toContain(balance ? 'BalanceUGX 25,000' : 'BalanceUGX 0')
})

it('distinguishes cancelled and collected receipts', async () => {
  expect((await load({ status: 'cancelled' })).text()).toContain('Order cancelled')
  expect((await load({ status: 'collected', collected_at: '2026-12-19' })).text()).toContain('Collected:')
})
