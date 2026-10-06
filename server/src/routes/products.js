const { Router } = require('express');
const { getDb } = require('../db');
const { requireRole } = require('../auth');

const router = Router();

router.get('/', (req, res) => {
  const { category, search } = req.query;
  let sql = 'SELECT id, name, category_id AS categoryId, price, available, image, description, sizes, color_bg, color_accent, sort_order AS sortOrder FROM products WHERE 1=1';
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
  res.json(rows.map(r => ({
    ...r,
    available: !!r.available,
    sizes: r.sizes ? JSON.parse(r.sizes) : null,
  })));
});

router.post('/', requireRole('admin', 'cashier'), (req, res) => {
  const { name, categoryId, price, available = true, image = null, description = null, sizes = null, sortOrder = 0 } = req.body;
  if (!name || !categoryId || price == null) {
    return res.status(400).json({ error: 'Campos requeridos: name, categoryId, price' });
  }
  const sizesJson = sizes ? JSON.stringify(sizes) : null;
  const result = getDb().prepare(
    'INSERT INTO products (name, category_id, price, available, image, description, sizes, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(name, categoryId, price, available ? 1 : 0, image, description, sizesJson, sortOrder || 0);

  const created = { id: result.lastInsertRowid, name, categoryId, price, available: !!available, image, description, sizes, sortOrder: sortOrder || 0 };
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

  const updatedProducts = db.prepare("SELECT id, name, category_id AS categoryId, price, available, image, description, sizes, color_bg, color_accent, sort_order AS sortOrder FROM products WHERE category_id IN (1, 2, 3) AND name NOT LIKE '%Sin Azúcar%'").all();
  const formatted = updatedProducts.map(p => ({ ...p, available: !!p.available, sizes: p.sizes ? JSON.parse(p.sizes) : null }));

  if (req.app.io) {
    req.app.io.emit('products:batch-updated', formatted);
  }

  res.json({ success: true, count: formatted.length, products: formatted });
});

router.put('/:id', requireRole('admin', 'cashier'), (req, res) => {
  const { name, categoryId, price, available, image, description, sizes, sortOrder } = req.body;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Producto no encontrado' });

  const sizesJson = sizes !== undefined ? (sizes ? JSON.stringify(sizes) : null) : undefined;
  db.prepare(`
    UPDATE products SET
      name = COALESCE(?, name),
      category_id = COALESCE(?, category_id),
      price = COALESCE(?, price),
      available = COALESCE(?, available),
      image = COALESCE(?, image),
      description = COALESCE(?, description),
      sizes = COALESCE(?, sizes),
      sort_order = COALESCE(?, sort_order)
    WHERE id = ?
  `).run(name, categoryId, price, available != null ? (available ? 1 : 0) : null, image, description, sizesJson !== undefined ? sizesJson : null, sortOrder !== undefined ? sortOrder : null, req.params.id);

  const updated = db.prepare('SELECT id, name, category_id AS categoryId, price, available, image, description, sizes, color_bg, color_accent, sort_order AS sortOrder FROM products WHERE id = ?').get(req.params.id);
  const formattedProduct = { ...updated, available: !!updated.available, sizes: updated.sizes ? JSON.parse(updated.sizes) : null };

  if (req.app.io) {
    req.app.io.emit('product:updated', formattedProduct);
  }

  res.json(formattedProduct);
});

router.patch('/:id/availability', requireRole('admin', 'cashier'), (req, res) => {
  const db = getDb();
  db.prepare('UPDATE products SET available = NOT available WHERE id = ?').run(req.params.id);
  const product = db.prepare('SELECT id, name, category_id AS categoryId, price, available, image, description, sizes, color_bg, color_accent, sort_order AS sortOrder FROM products WHERE id = ?').get(req.params.id);
  if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
  const formattedProduct = { ...product, available: !!product.available, sizes: product.sizes ? JSON.parse(product.sizes) : null };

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
