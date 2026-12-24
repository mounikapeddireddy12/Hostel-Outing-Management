const form = document.getElementById("loginForm");

if (form) {

    form.addEventListener("submit", async function(event) {

        event.preventDefault();

        const email =
            document.getElementById("email").value.trim();

        const password =
            document.getElementById("password").value;

        if (!email || !password) {
            alert("Please enter your email and password.");
            return;
        }

        try {

            const response = await fetch(
                "http://localhost:5000/login",
                {
                    method: "POST",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify({
                        email: email,
                        password: password
                    })
                }
            );

            const data = await response.json();

            console.log("LOGIN RESPONSE:", data);

            if (!data.success) {
                alert(data.message);
                return;
            }

            // Save logged-in user
            localStorage.setItem(
                "user",
                JSON.stringify(data.user)
            );

            console.log(
                "SAVED USER:",
                localStorage.getItem("user")
            );

            if (data.user.role === "student") {

                window.location.href = "student.html";

            } else if (data.user.role === "warden") {

                window.location.href = "warden.html";

            } else if (data.user.role === "security") {

                window.location.href = "security.html";

            } else if (data.user.role === "admin") {

                window.location.href = "admin.html";

            } else {

                alert("Unknown user role.");

            }

        } catch (error) {

            console.error("LOGIN ERROR:", error);

            alert(
                "Cannot connect to the server. Make sure server.js is running."
            );
        }

    });

}