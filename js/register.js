
document.getElementById("registerForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    const displayName = document.getElementById("displayName").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const message = document.getElementById("message");
    const button = document.getElementById("registerButton");

    message.textContent = "";
    button.disabled = true;
    button.textContent = "Creating account...";

    try {
        const { data, error } = await supabaseClient.auth.signUp({
            email,
            password,
            options: {
                data: {
                    display_name: displayName
                }
            }
        });

        if (error) throw error;

        if (data.session) {
            window.location.href = "dashboard.html";
        } else {
            message.textContent =
                "Account created! Check your email to confirm your account before logging in.";
            message.className = "auth-message success";
            button.textContent = "Account created";
        }

    } catch (error) {
        message.textContent = error.message;
        message.className = "auth-message error";
        button.disabled = false;
        button.textContent = "Create account";
    }
});
