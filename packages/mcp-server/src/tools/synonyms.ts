/**
 * What people say, in English or Spanish, and what the names of the actions say. Without accents nor plurals.
 * `paqui_find` also looks for these: an action that nobody finds is as good as none.
 */
const SYNONYMS: [string[], string[]][] = [
  // Things
  [['customer', 'client', 'cliente'], ['customer', 'contact']],
  [['supplier', 'vendor', 'proveedor', 'proveedore'], ['supplier', 'contact', 'purchase']],
  [['representative', 'comercial', 'comerciale'], ['representative', 'contact']],
  [['contacto'], ['contact']],
  [['factura'], ['invoice']],
  [['borrador', 'borradore'], ['draft']],
  [['quote', 'estimate', 'presupuesto'], ['proforma']],
  [['expense', 'receipt', 'ticket', 'gasto', 'compra'], ['purchase', 'expense']],
  [['albaran', 'albarane'], ['delivery', 'note']],
  [['tarifa'], ['price', 'list']],
  [['precio'], ['price']],
  [['producto', 'servicio', 'service', 'articulo', 'article'], ['product']],
  [['vencimiento', 'overdue', 'unpaid', 'impagado', 'moroso', 'debt', 'deuda'], ['due']],
  [['recordatorio', 'aviso'], ['reminder']],
  [['impuesto', 'iva', 'irpf', 'vat', 'tax'], ['tax']],
  [['trimestre', 'trimestral', 'quarter', 'quarterly'], ['quarter', 'quarterly']],
  [['gestoria', 'gestor', 'asesor'], ['accountant']],
  [['calendario', 'deadline'], ['calendar']],
  [['equipo', 'empleado', 'employee', 'colleague', 'usuario', 'user'], ['team', 'member']],
  [['empresa', 'negocio', 'company', 'business', 'workspace'], ['organization', 'business']],
  [['documento', 'archivo', 'file'], ['document']],
  [['etiqueta', 'label'], ['tag']],
  [['numeracion', 'numbering', 'serie'], ['series']],
  [['logo', 'diseno', 'design', 'plantilla', 'template', 'iban', 'bank'], ['branding']],
  [['revenue', 'sale', 'profit', 'beneficio', 'venta', 'facturado', 'facturacion'], ['summary', 'metric']],
  // What is done with them
  [['new', 'add', 'register', 'nuevo', 'nueva', 'crear', 'crea', 'anadir', 'registrar'], ['create', 'add']],
  [['edit', 'change', 'modify', 'cambiar', 'cambia', 'editar', 'modificar'], ['update', 'set']],
  [['remove', 'borrar', 'borra', 'eliminar', 'quitar'], ['delete', 'remove']],
  [['enviar', 'envia', 'mandar', 'manda', 'email', 'correo'], ['send', 'email']],
  [['emitir', 'emite'], ['issue']],
  [['invitar', 'invita'], ['invite']],
  [['descargar', 'pdf', 'print', 'imprimir', 'imprime', 'imprimelo', 'imprimirlo'], ['download']],
  [['buscar', 'busca', 'find'], ['search', 'list']],
  [['paid', 'pagado', 'pagada', 'cobrado', 'cobrada'], ['paid', 'statu']],
  [['raise', 'increase', 'subir', 'bajar'], ['adjust']],
];

const synonymsByWord = new Map(SYNONYMS.flatMap(([said, names]) => said.map(word => [word, names] as const)));

export function getSynonyms(word: string): readonly string[] {
  return synonymsByWord.get(word) ?? [];
}
