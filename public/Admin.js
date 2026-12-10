var statusEl = document.getElementById("admin-status");

function fillTable(bodyId, rows, fields) {
	var body = document.getElementById(bodyId);
	rows.forEach(function (row) {
		var tr = document.createElement("tr");
		fields.forEach(function (field) {
			var td = document.createElement("td");
			td.textContent = field === "total" ? "₱" + Number(row[field]).toLocaleString("en-US") : row[field];
			tr.appendChild(td);
		});
		body.appendChild(tr);
	});
}

function load(url) {
	return fetch(url).then(function (res) {
		if (!res.ok) { throw new Error("Not allowed"); }
		return res.json();
	});
}

window.authReady.then(function (user) {
	if (!user || user.role !== "admin") {
		window.location.href = "login.html";
		return;
	}
	statusEl.textContent = "Logged in as " + user.name + ".";
	return Promise.all([load("/api/admin/orders"), load("/api/admin/messages")]).then(function (data) {
		fillTable("orders-body", data[0], ["id", "full_name", "phone", "address", "total"]);
		fillTable("messages-body", data[1], ["id", "name", "email", "subject", "message"]);
	});
}).catch(function () {
	statusEl.textContent = "Could not load the admin data.";
});
