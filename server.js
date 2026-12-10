// RAN Clothing backend: serves the website and saves orders + contact messages to MySQL
require("dotenv").config();
const express = require("express");
const path = require("path");
const mysql = require("mysql2/promise");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Railway gives MYSQL_URL to services that reference the MySQL database.
// Locally you can put the same values in a .env file instead.
const pool = process.env.MYSQL_URL
	? mysql.createPool(process.env.MYSQL_URL)
	: mysql.createPool({
		host: process.env.MYSQLHOST,
		port: process.env.MYSQLPORT,
		user: process.env.MYSQLUSER,
		password: process.env.MYSQLPASSWORD,
		database: process.env.MYSQLDATABASE,
	});

// Prices live on the server so nobody can change them in the browser
const PRODUCTS = {
	tee: { name: "Ran Oversized Tee", price: 599 },
	hoodie: { name: "Ran Black Hoodie", price: 799 },
	cargo: { name: "Ran Cargo Pants", price: 299 },
};

function text(value, max) {
	return typeof value === "string" ? value.trim().slice(0, max) : "";
}

// Place an order
app.post("/api/orders", async (req, res) => {
	const name = text(req.body.name, 100);
	const phone = text(req.body.phone, 30);
	const address = text(req.body.address, 1000);
	const items = req.body.items || {};

	if (!name || !phone || !address) {
		return res.status(400).json({ error: "Please fill in your name, phone and address." });
	}

	const lines = [];
	let total = 0;
	for (const id of Object.keys(PRODUCTS)) {
		const qty = parseInt(items[id], 10);
		if (qty > 0 && qty <= 20) {
			lines.push({ id, qty, price: PRODUCTS[id].price });
			total += qty * PRODUCTS[id].price;
		}
	}
	if (lines.length === 0) {
		return res.status(400).json({ error: "Your cart is empty." });
	}

	let conn;
	try {
		conn = await pool.getConnection();
		await conn.beginTransaction();
		const [result] = await conn.execute(
			"INSERT INTO orders (full_name, phone, address, total) VALUES (?, ?, ?, ?)",
			[name, phone, address, total]
		);
		for (const line of lines) {
			await conn.execute(
				"INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)",
				[result.insertId, line.id, line.qty, line.price]
			);
		}
		await conn.commit();
		res.json({ orderId: result.insertId, total });
	} catch (err) {
		if (conn) { await conn.rollback().catch(() => {}); }
		console.error("Order failed:", err);
		res.status(500).json({ error: "Could not place your order. Please try again." });
	} finally {
		if (conn) { conn.release(); }
	}
});

// Send a contact message
app.post("/api/contact", async (req, res) => {
	const name = text(req.body.name, 100);
	const email = text(req.body.email, 150);
	const subject = text(req.body.subject, 150);
	const message = text(req.body.message, 500);

	if (!name || !email.includes("@") || !subject || message.length < 10) {
		return res.status(400).json({ error: "Please complete every field (message needs at least 10 characters)." });
	}

	try {
		await pool.execute(
			"INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)",
			[name, email, subject, message]
		);
		res.json({ ok: true });
	} catch (err) {
		console.error("Contact failed:", err);
		res.status(500).json({ error: "Could not send your message. Please try again." });
	}
});

// Railway sets PORT automatically
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("RAN Clothing running on port " + PORT));
