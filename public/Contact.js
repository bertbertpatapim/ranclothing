var contactForm = document.querySelector(".contact-form");
var contactStatus = document.getElementById("contact-message");

// Send the message to the database, then show the "Message sent!" popup
contactForm.addEventListener("submit", function (event) {
	var sendBtn = contactForm.querySelector('button[type="submit"]');

	event.preventDefault();
	sendBtn.disabled = true;
	contactStatus.textContent = "Sending...";

	fetch("/api/contact", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			name: document.getElementById("name").value,
			email: document.getElementById("email").value,
			subject: document.getElementById("subject").value,
			message: document.getElementById("message").value
		})
	})
		.then(function (res) {
			return res.json().then(function (data) {
				if (!res.ok) { throw new Error(data.error || "Something went wrong."); }
			});
		})
		.then(function () {
			contactStatus.textContent = "";
			contactForm.reset();
			window.location.hash = "sent";
		})
		.catch(function (err) {
			contactStatus.textContent = err.message;
		})
		.finally(function () {
			sendBtn.disabled = false;
		});
});
