var CART_KEY = "ranCart";

var form = document.getElementById("order-form");
var qtyInputs = document.querySelectorAll(".qty-input");
var grandTotal = document.getElementById("grand-total");
var totalQty = document.getElementById("total-qty");
var message = document.getElementById("cart-message");
var thanksTotal = document.getElementById("thanks-total");

function formatPeso(amount) {
	return "₱" + amount.toLocaleString("en-US");
}

// Keeps each quantity between 0 and 20
function cleanQty(input) {
	var qty = parseInt(input.value, 10);
	if (isNaN(qty) || qty < 0) { qty = 0; }
	if (qty > 20) { qty = 20; }
	input.value = qty;
	return qty;
}

// Loads the items added from the product page
function loadSavedCart() {
	var saved = {};
	try {
		saved = JSON.parse(localStorage.getItem(CART_KEY)) || {};
	} catch (e) {}

	qtyInputs.forEach(function (input) {
		var id = input.closest("tr").id;
		if (saved[id]) { input.value = saved[id]; }
	});
}

// Remembers the current quantities so they stay when you leave the page
function saveCart() {
	var cart = {};
	qtyInputs.forEach(function (input) {
		var qty = Number(input.value);
		if (qty > 0) { cart[input.closest("tr").id] = qty; }
	});
	try {
		localStorage.setItem(CART_KEY, JSON.stringify(cart));
	} catch (e) {}
}

// Recalculates every line, the item count and the grand total
function updateTotals() {
	var total = 0;
	var items = 0;

	qtyInputs.forEach(function (input) {
		var qty = cleanQty(input);
		var lineTotal = qty * Number(input.dataset.price);
		input.closest("tr").querySelector(".line-total").textContent = formatPeso(lineTotal);
		total += lineTotal;
		items += qty;
	});

	grandTotal.textContent = formatPeso(total);
	totalQty.textContent = items + (items === 1 ? " item" : " items");
	if (items > 0) { message.textContent = ""; }

	saveCart();

	return { total: total, items: items };
}

qtyInputs.forEach(function (input) {
	input.addEventListener("input", updateTotals);
	input.addEventListener("change", updateTotals);
});

// Place Order: need at least one item, save it to the database, then show the thank-you popup
form.addEventListener("submit", function (event) {
	var cart = updateTotals();
	var submitBtn = form.querySelector('button[type="submit"]');

	event.preventDefault();

	if (cart.items === 0) {
		message.textContent = "Your cart is empty. Set a quantity for at least one item.";
		qtyInputs[0].focus();
		return;
	}

	var items = {};
	qtyInputs.forEach(function (input) {
		items[input.closest("tr").id] = Number(input.value);
	});

	if (!window.ranUser) {
		message.textContent = "Please log in first. Taking you to the login page...";
		setTimeout(function () { window.location.href = "login.html?next=cart.html"; }, 1200);
		return;
	}

	submitBtn.disabled = true;
	message.textContent = "Placing your order...";

	fetch("/api/orders", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			name: document.getElementById("name").value,
			phone: document.getElementById("phone").value,
			address: document.getElementById("address").value,
			items: items
		})
	})
		.then(function (res) {
			if (res.status === 401) {
				window.ranUser = null;
				window.location.href = "login.html?next=cart.html";
				throw new Error("Please log in first.");
			}
			return res.json().then(function (data) {
				if (!res.ok) { throw new Error(data.error || "Something went wrong."); }
				return data;
			});
		})
		.then(function (data) {
			thanksTotal.textContent = "Order #" + data.orderId + " - total: " + formatPeso(data.total);
			window.location.hash = "thanks";
			form.reset();
			updateTotals();
			message.textContent = "";
		})
		.catch(function (err) {
			message.textContent = err.message;
		})
		.finally(function () {
			submitBtn.disabled = false;
		});
});

// Clear button also resets the totals and message
form.addEventListener("reset", function () {
	setTimeout(function () {
		updateTotals();
		message.textContent = "";
	}, 0);
});

loadSavedCart();
updateTotals();

// Login is required to order: show a note for guests, prefill the name for customers
window.authReady.then(function (user) {
	if (!user) {
		document.getElementById("login-note").style.display = "block";
	} else if (!document.getElementById("name").value) {
		document.getElementById("name").value = user.name;
	}
});
