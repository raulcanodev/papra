import { z } from 'zod';
import { API_KEY_PERMISSIONS } from '../permissions';
import { organizationPath, pick, segment, withoutUndefined } from '../request';
import { defineOrganizationTool } from '../tool-definition';
import { amountToMinor, percentToBps } from '../units';
import { amountSchema, idSchema, optionalText, percentSchema, READ_ONLY_NOTE } from './schemas';

const fields = {
  name: z.string().trim().min(1).max(200),
  description: optionalText(1_000),
  discountPercent: percentSchema('Discount over the catalog price for the products without a price of their own in the list.'),
  isDefault: z.boolean().describe('Used for the customers without a price list'),
};

type StoredItem = { productId: string; priceMinor: number; overridesShipping: boolean; shippingRateId: string | null };
type StoredPriceList = { name: string; description: string | null; discountRateBps: number; defaultShippingRateId: string | null; isDefault: boolean; items: StoredItem[] };

const LIST_KEYS = ['name', 'description', 'discountRateBps', 'defaultShippingRateId', 'isDefault'] as const;
const listPath = (organizationId: string, priceListId: string, suffix = '') => organizationPath(organizationId, `/pricing/price-lists/${segment(priceListId)}${suffix}`);
const listIdInput = { priceListId: idSchema('Price list ID') };

export const priceListTools = [
  defineOrganizationTool({
    name: 'list_price_lists',
    title: 'List price lists',
    description: `List the price lists (tarifas) for groups of customers. ${READ_ONLY_NOTE}`,
    risk: 'read',
    permission: API_KEY_PERMISSIONS.PRODUCTS.READ,
    run: (_input, { api, organizationId }) => api.request('GET', organizationPath(organizationId, '/pricing/price-lists')),
  }),
  defineOrganizationTool({
    name: 'get_price_list',
    title: 'Get price list',
    description: `Get a price list with its prices, margins and the customers it applies to. ${READ_ONLY_NOTE}`,
    risk: 'read',
    permission: API_KEY_PERMISSIONS.PRODUCTS.READ,
    input: listIdInput,
    run: ({ priceListId }, { api, organizationId }) => api.request('GET', listPath(organizationId, priceListId)),
  }),
  defineOrganizationTool({
    name: 'get_contact_prices',
    title: 'Get customer prices',
    description: `The prices a given customer pays, from the price list that applies to them. Look here before invoicing a customer with special prices. ${READ_ONLY_NOTE}`,
    risk: 'read',
    permission: API_KEY_PERMISSIONS.PRODUCTS.READ,
    input: { contactId: idSchema('Contact ID of the customer') },
    run: ({ contactId }, { api, organizationId }) => api.request('GET', organizationPath(organizationId, `/pricing/contacts/${segment(contactId)}/prices`)),
  }),
  defineOrganizationTool({
    name: 'create_price_list',
    title: 'Create price list',
    description: 'Create an empty price list (tarifa). Then set its prices with set_price_list_prices and give it to customers with set_contact_price_list.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.PRODUCTS.CREATE,
    input: { ...fields, discountPercent: fields.discountPercent.default(0), isDefault: fields.isDefault.default(false) },
    run: ({ discountPercent, ...list }, { api, organizationId }) => api.request('POST', organizationPath(organizationId, '/pricing/price-lists'), { ...list, discountRateBps: percentToBps(discountPercent) }),
  }),
  defineOrganizationTool({
    name: 'update_price_list',
    title: 'Update price list',
    description: 'Change the name, description, general discount or default flag of a price list. Only the fields you pass change; its prices stay.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.PRODUCTS.UPDATE,
    input: { ...listIdInput, name: fields.name.optional(), description: fields.description, discountPercent: fields.discountPercent.optional(), isDefault: fields.isDefault.optional() },
    run: async ({ priceListId, discountPercent, ...changes }, { api, organizationId }) => {
      const path = listPath(organizationId, priceListId);
      const { priceList } = await api.request<{ priceList: StoredPriceList }>('GET', path);

      return api.request('PUT', path, {
        ...pick(priceList, LIST_KEYS),
        ...withoutUndefined(changes),
        ...(discountPercent === undefined ? {} : { discountRateBps: percentToBps(discountPercent) }),
      });
    },
  }),
  defineOrganizationTool({
    name: 'set_price_list_prices',
    title: 'Set price list prices',
    description: 'Set the price of one or several products in a price list. The other prices of the list stay as they are.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.PRODUCTS.UPDATE,
    input: {
      ...listIdInput,
      prices: z.array(z.object({ productId: idSchema('Product ID'), price: amountSchema('Price WITHOUT tax.') })).min(1).max(500),
    },
    run: async ({ priceListId, prices }, { api, organizationId }) => {
      const { priceList } = await api.request<{ priceList: StoredPriceList }>('GET', listPath(organizationId, priceListId));
      const items = new Map(priceList.items.map(item => [item.productId, pick(item, ['productId', 'priceMinor', 'overridesShipping', 'shippingRateId'])]));

      for (const { productId, price } of prices) {
        items.set(productId, { productId, overridesShipping: false, shippingRateId: null, ...items.get(productId), priceMinor: amountToMinor(price) });
      }

      return api.request('PUT', listPath(organizationId, priceListId, '/items'), { items: [...items.values()] });
    },
  }),
  defineOrganizationTool({
    name: 'adjust_price_list',
    title: 'Raise or cut a price list',
    description: 'Raise or cut EVERY price of a list by a percentage, e.g. +3% for the new year.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.PRODUCTS.UPDATE,
    input: { ...listIdInput, direction: z.enum(['increase', 'decrease']), percent: z.number().min(0.01).max(1_000).describe('Always positive: 3 is 3%') },
    run: ({ priceListId, direction, percent }, { api, organizationId }) => api.request('POST', listPath(organizationId, priceListId, '/adjust'), { direction, rateBps: percentToBps(percent) }),
  }),
  defineOrganizationTool({
    name: 'set_contact_price_list',
    title: 'Set customer price list',
    description: 'Choose the price list of a customer. null takes it away and the default one applies.',
    risk: 'write',
    permission: API_KEY_PERMISSIONS.CONTACTS.UPDATE,
    input: { contactId: idSchema('Contact ID of the customer'), priceListId: z.string().trim().min(1).nullable() },
    run: ({ contactId, priceListId }, { api, organizationId }) => api.request('PUT', organizationPath(organizationId, `/pricing/contacts/${segment(contactId)}/price-list`), { priceListId }),
  }),
  defineOrganizationTool({
    name: 'delete_price_list',
    title: 'Delete price list',
    description: 'Archive a price list: its customers go back to the default prices. Existing invoices do not change.',
    risk: 'destructive',
    permission: API_KEY_PERMISSIONS.PRODUCTS.DELETE,
    input: listIdInput,
    run: ({ priceListId }, { api, organizationId }) => api.request('DELETE', listPath(organizationId, priceListId)),
  }),
];
