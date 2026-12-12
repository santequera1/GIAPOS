const { Router } = require('express');
const { getDb } = require('../db');
const { requireRole } = require('../auth');

const router = Router();

const PRODUCT_SELECT = `
  SELECT
    id,
    name,
    category_id AS categoryId,
    price,
    available,
    image,
    description,
    sizes,
    color_bg,
    color_accent,
    sort_order AS sortOrder,
    format_config AS formatConfig
  FROM products
`;

function parseJsonSafe(str) {
  if (!str) return null;
  try {
    return typeof str === 'string' ? JSON.parse(str) : str;
  } catch {
    return null;
  }
}

function formatProductRow(r) {
  if (!r) return null;
  return {
    ...r,
    available: !!r.available,
    sizes: parseJsonSafe(r.sizes),
    formatConfig: parseJsonSafe(r.formatConfig),
  };
}

router.get('/', (req, res) => {
  const { category, search } = req.query;
  let sql = `${PRODUCT_SELECT} WHERE 1=1`;
  const params = [];

  if (category) {
    sql += ' AND category_id = ?';
    params.push(category);
  }
  if (search) {
    sql += ' AND name LIKE ?';
    params.push(`%${search}%`);
  }
  sql += ' ORDER BY CASE WHEN sort_order > 0 THEN 0 ELSE 1 END, sort_order ASC, category_id ASC, id ASC';

  const rows = getDb().prepare(sql).all(...params);
  res.json(rows.map(formatProductRow));
});

router.post('/', requireRole('admin', 'cashier'), (req, res) => {
  const {
    name,
    categoryId,
    price,
    available = true,
    image = null,
    description = null,
    sizes = null,
    sortOrder = 0,
    formatConfig = null,
  } = req.body;

  if (!name || !categoryId || price == null) {
    return res.status(400).json({ error: 'Campos requeridos: name, categoryId, price' });
  }
  const sizesJson = sizes ? JSON.stringify(sizes) : null;
  const formatConfigJson = formatConfig ? JSON.stringify(formatConfig) : null;

  const result = getDb().prepare(
    'INSERT INTO products (name, category_id, price, available, image, description, sizes, sort_order, format_config) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(name, categoryId, price, available ? 1 : 0, image, description, sizesJson, sortOrder || 0, formatConfigJson);

  const created = formatProductRow(
    getDb().prepare(`${PRODUCT_SELECT} WHERE id = ?`).get(result.lastInsertRowid)
  );
  if (req.app.io) {
    req.app.io.emit('product:created', created);
  }

  res.status(201).json(created);
});

router.post('/sync-gelato-sizes', requireRole('admin', 'cashier'), (req, res) => {
  const { sizes } = req.body;
  if (!sizes || !Array.isArray(sizes) || sizes.length === 0) {
    return res.status(400).json({ error: 'Array de tamaños requerido' });
  }
  const db = getDb();
  const sizesJson = JSON.stringify(sizes);
  const smallPrice = sizes.find(s => /peque/i.test(s.name) || /1/i.test(s.name))?.price || sizes[0].price;

  db.prepare("UPDATE products SET sizes = ?, price = ? WHERE category_id IN (1, 2, 3) AND name NOT LIKE '%Sin Azúcar%'").run(sizesJson, smallPrice);

  const updatedProducts = db.prepare(`${PRODUCT_SELECT} WHERE category_id IN (1, 2, 3) AND name NOT LIKE '%Sin Azúcar%'`).all();
  const formatted = updatedProducts.map(formatProductRow);

  if (req.app.io) {
    req.app.io.emit('products:batch-updated', formatted);
  }

  res.json({ success: true, count: formatted.length, products: formatted });
});

router.put('/:id', requireRole('admin', 'cashier'), (req, res) => {
  const { name, categoryId, price, available, image, description, sizes, sortOrder, formatConfig } = req.body;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Producto no encontrado' });

  const sizesJson = sizes !== undefined ? (sizes ? JSON.stringify(sizes) : null) : existing.sizes;
  const formatConfigJson = formatConfig !== undefined ? (formatConfig ? JSON.stringify(formatConfig) : null) : existing.format_config;

  db.prepare(`
    UPDATE products SET
      name = COALESCE(?, name),
      category_id = COALESCE(?, category_id),
      price = COALESCE(?, price),
      available = COALESCE(?, available),
      image = COALESCE(?, image),
      description = COALESCE(?, description),
      sizes = ?,
      sort_order = COALESCE(?, sort_order),
      format_config = ?
    WHERE id = ?
  `).run(
    name ?? null,
    categoryId ?? null,
    price ?? null,
    available != null ? (available ? 1 : 0) : null,
    image !== undefined ? image : null,
    description !== undefined ? description : null,
    sizesJson,
    sortOrder !== undefined ? sortOrder : null,
    formatConfigJson,
    req.params.id
  );

  const updated = db.prepare(`${PRODUCT_SELECT} WHERE id = ?`).get(req.params.id);
  const formattedProduct = formatProductRow(updated);

  if (req.app.io) {
    req.app.io.emit('product:updated', formattedProduct);
  }

  res.json(formattedProduct);
});

router.patch('/:id/format-config', requireRole('admin', 'cashier'), (req, res) => {
  const { formatKey, enabled, image, price, price2 } = req.body;
  const validKeys = ['vaso_4oz', 'vaso_6oz', 'cono', 'litro'];
  if (!formatKey || !validKeys.includes(formatKey)) {
    return res.status(400).json({ error: 'formatKey inválido (vaso_4oz, vaso_6oz, cono, litro)' });
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Producto no encontrado' });

  const currentConfig = parseJsonSafe(existing.format_config) || {};
  const prevEntry = currentConfig[formatKey] || { enabled: true };
  const nextEntry = {
    ...prevEntry,
    ...(enabled !== undefined ? { enabled: !!enabled } : {}),
    ...(image !== undefined ? { image } : {}),
    ...(price !== undefined ? { price: price === null ? null : Number(price) } : {}),
    ...(price2 !== undefined ? { price2: price2 === null ? null : Number(price2) } : {}),
  };
  const nextConfig = {
    ...currentConfig,
    [formatKey]: nextEntry,
  };

  if (formatKey === 'vaso_6oz' && image !== undefined && image !== null) {
    db.prepare('UPDATE products SET format_config = ?, image = ? WHERE id = ?')
      .run(JSON.stringify(nextConfig), image, req.params.id);
  } else {
    db.prepare('UPDATE products SET format_config = ? WHERE id = ?')
      .run(JSON.stringify(nextConfig), req.params.id);
  }

  const updated = db.prepare(`${PRODUCT_SELECT} WHERE id = ?`).get(req.params.id);
  const formattedProduct = formatProductRow(updated);

  if (req.app.io) {
    req.app.io.emit('product:updated', formattedProduct);
  }

  res.json(formattedProduct);
});

router.patch('/:id/availability', requireRole('admin', 'cashier'), (req, res) => {
  const db = getDb();
  db.prepare('UPDATE products SET available = NOT available WHERE id = ?').run(req.params.id);
  const product = db.prepare(`${PRODUCT_SELECT} WHERE id = ?`).get(req.params.id);
  if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
  const formattedProduct = formatProductRow(product);

  if (req.app.io) {
    req.app.io.emit('product:updated', formattedProduct);
  }

  res.json(formattedProduct);
});

router.delete('/:id', requireRole('admin', 'cashier'), (req, res) => {
  const db = getDb();
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);

  if (req.app.io) {
    req.app.io.emit('product:deleted', { id: Number(req.params.id) });
  }

  res.json({ success: true });
});

module.exports = router;
