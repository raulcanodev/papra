// How an agent takes someone from an empty account to a workspace ready to invoice
export const SETUP_GUIDE = [
  'When the user asks for help setting up Paqui:',
  '1) call get_account_setup and, with an organization, get_setup_status.',
  '2) Fill in what you already know about the business from your memory and this conversation; ask only for what is missing, all together in one short message. Never invent a tax ID, an address, an IBAN or a tax rate, and never take one from memory without showing it to the user first.',
  '3) Show everything you are going to save and wait for the OK.',
  '4) Save it: create_organization if there is none, update_fiscal_profile, update_invoice_series (ask for the last invoice number issued), update_invoice_branding (color and IBAN), create_tax_rate when a rate is missing, and create_contacts / create_products if the user has a list.',
  '5) Call get_setup_status again, tell the user what is ready and what is left (the logo is uploaded in the app), and finish with complete_setup.',
].join(' ');
