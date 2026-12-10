// RAN Clothing backend: serves the website and saves orders + contact messages to MySQL
require("dotenv").config();
const express = require("express");
const path = require("path");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");

const app = express();
app.use(express.json());
app.use(cookieParser());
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


// ---------- Authentication (customers + admin) ----------
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) { console.warn("JWT_SECRET is not set. Set it before going live."); }
const SECRET = JWT_SECRET || "dev-only-secret";

function setLoginCookie(res, user) {
	const token = jwt.sign({ id: user.id, role: user.role, name: user.full_name }, SECRET, { expiresIn: "7d" });
	res.cookie("token", token, {
		httpOnly: true,
		sameSite: "lax",
		secure: process.env.NODE_ENV === "production",
		maxAge: 7 * 24 * 60 * 60 * 1000,
	});
}

function readUser(req) {
	try { return jwt.verify(req.cookies.token, SECRET); } catch (e) { return null; }
}

function requireLogin(req, res, next) {
	const user = readUser(req);
	if (!user) { return res.status(401).json({ error: "Please log in first." }); }
	req.user = user;
	next();
}

function requireAdmin(req, res, next) {
	const user = readUser(req);
	if (!user || user.role !== "admin") { return res.status(403).json({ error: "Admins only." }); }
	req.user = user;
	next();
}

// Keep the admin account in sync with the ADMIN_EMAIL / ADMIN_PASSWORD variables.
// Runs at every start: creates the admin, or fixes its password/role if they changed.
async function seedAdmin() {
	const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
	const password = process.env.ADMIN_PASSWORD || "";
	if (!email || !password) {
		console.warn("ADMIN_EMAIL or ADMIN_PASSWORD is not set, so no admin account was created.");
		return;
	}
	try {
		const [rows] = await pool.execute("SELECT id, password_hash, role FROM users WHERE email = ?", [email]);
		if (rows.length === 0) {
			const hash = await bcrypt.hash(password, 10);
			await pool.execute(
				"INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'admin')",
				["Admin", email, hash]
			);
			console.log("Admin account created for " + email);
		} else {
			const same = await bcrypt.compare(password, rows[0].password_hash);
			if (!same || rows[0].role !== "admin") {
				const hash = await bcrypt.hash(password, 10);
				await pool.execute("UPDATE users SET password_hash = ?, role = 'admin' WHERE id = ?", [hash, rows[0].id]);
				console.log("Admin account updated for " + email);
			} else {
				console.log("Admin account OK for " + email);
			}
		}
	} catch (err) {
		console.error("Could not set up the admin account (is the users table created?):", err.message);
	}
}

app.post("/api/register", async (req, res) => {
	const name = text(req.body.name, 100);
	const email = text(req.body.email, 150).toLowerCase();
	const password = typeof req.body.password === "string" ? req.body.password : "";

	if (!name || !email.includes("@") || password.length < 8) {
		return res.status(400).json({ error: "Enter your name, a valid email, and a password of at least 8 characters." });
	}
	try {
		const hash = await bcrypt.hash(password, 10);
		const [result] = await pool.execute(
			"INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'customer')",
			[name, email, hash]
		);
		setLoginCookie(res, { id: result.insertId, role: "customer", full_name: name });
		res.json({ role: "customer", name });
	} catch (err) {
		if (err.code === "ER_DUP_ENTRY") {
			return res.status(409).json({ error: "That email is already registered. Try logging in." });
		}
		console.error("Register failed:", err);
		res.status(500).json({ error: "Could not create your account. Please try again." });
	}
});

app.post("/api/login", async (req, res) => {
	const email = text(req.body.email, 150).toLowerCase();
	const password = typeof req.body.password === "string" ? req.body.password : "";
	try {
		const [rows] = await pool.execute("SELECT * FROM users WHERE email = ?", [email]);
		const user = rows[0];
		const ok = user && await bcrypt.compare(password, user.password_hash);
		if (!ok) { return res.status(401).json({ error: "Wrong email or password." }); }
		setLoginCookie(res, user);
		res.json({ role: user.role, name: user.full_name });
	} catch (err) {
		console.error("Login failed:", err);
		res.status(500).json({ error: "Could not log you in. Please try again." });
	}
});

app.post("/api/logout", (req, res) => {
	res.clearCookie("token");
	res.json({ ok: true });
});

app.get("/api/me", (req, res) => {
	const user = readUser(req);
	if (!user) { return res.status(401).json({ error: "Not logged in." }); }
	res.json({ id: user.id, role: user.role, name: user.name });
});

// Admin: view orders and contact messages
app.get("/api/admin/orders", requireAdmin, async (req, res) => {
	try {
		const [rows] = await pool.execute(
			"SELECT id, full_name, phone, address, total, user_id FROM orders ORDER BY id DESC LIMIT 200"
		);
		res.json(rows);
	} catch (err) {
		console.error(err);
		res.status(500).json({ error: "Could not load orders." });
	}
});

app.get("/api/admin/messages", requireAdmin, async (req, res) => {
	try {
		const [rows] = await pool.execute(
			"SELECT id, name, email, subject, message FROM contact_messages ORDER BY id DESC LIMIT 200"
		);
		res.json(rows);
	} catch (err) {
		console.error(err);
		res.status(500).json({ error: "Could not load messages." });
	}
});

// Place an order (login required)
app.post("/api/orders", requireLogin, async (req, res) => {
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
			"INSERT INTO orders (full_name, phone, address, total, user_id) VALUES (?, ?, ?, ?, ?)",
			[name, phone, address, total, req.user.id]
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
app.listen(PORT, () => {
	console.log("RAN Clothing running on port " + PORT);
	seedAdmin();
});