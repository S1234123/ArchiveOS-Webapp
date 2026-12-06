
document.getElementById("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const message = document.getElementById("message");
    const button = document.getElementById("loginButton");

    message.textContent = "";
    button.disabled = true;
    button.textContent = "Signing in...";

    try {
        const { error } = await supabaseClient.auth.signInWithPassword({
            email,
            password
        });

        if (error) throw error;

        window.location.href = "dashboard.html";

    } catch (error) {
        message.textContent = error.message;
        message.className = "auth-message error";
        button.disabled = false;
        button.textContent = "Sign in";
    }
});
