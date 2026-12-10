// Runs on every page: finds out who is logged in and fixes up the nav
window.ranUser = null;

window.authReady = fetch("/api/me")
	.then(function (res) { return res.ok ? res.json() : null; })
	.catch(function () { return null; })
	.then(function (user) {
		window.ranUser = user;
		var nav = document.querySelector("nav");
		if (nav) {
			if (user) {
				if (user.role === "admin") {
					var admin = document.createElement("a");
					admin.href = "admin.html";
					admin.textContent = "Admin";
					nav.appendChild(admin);
				}
				var out = document.createElement("a");
				out.href = "#";
				out.textContent = "Logout (" + user.name + ")";
				out.addEventListener("click", function (e) {
					e.preventDefault();
					fetch("/api/logout", { method: "POST" }).then(function () {
						window.location.href = "index.html";
					});
				});
				nav.appendChild(out);
			} else {
				var inn = document.createElement("a");
				inn.href = "login.html";
				inn.textContent = "Login";
				nav.appendChild(inn);
			}
		}
		return user;
	});
