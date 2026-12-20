import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import Brand from "../components/Brand";
import { API_URL } from "../services/api";

function Login() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const response = await axios.post(
        `${API_URL}/api/auth/login`,
        {
          email,
          password,
        }
      );

      localStorage.setItem("token", response.data.token);
      localStorage.setItem("user", JSON.stringify(response.data.user));

      navigate("/dashboard");
    } catch (error) {
      setError(
        error.response?.data?.message || "Login failed"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-ambient" aria-hidden="true">
        <span className="ambient-orb ambient-orb-one" />
        <span className="ambient-orb ambient-orb-two" />
      </div>
      <main className="auth-layout">
        <section className="auth-story">
          <Brand />
          <div className="auth-story-copy">
            <span className="eyebrow">BETTER TOGETHER</span>
            <h1>Make room<br />for <span>good ideas.</span></h1>
            <p>A calmer space for real conversations, shared moments, and the work that moves you forward.</p>
          </div>
          <div className="auth-story-footer">
            <span className="status-dot" /> A little closer, wherever you are.
          </div>
        </section>

        <section className="auth-card">
          <div className="auth-card-heading">
            <span className="eyebrow">WELCOME BACK</span>
            <h2>Sign in to StreamSync</h2>
            <p>Your people are one conversation away.</p>
          </div>

          <form onSubmit={handleLogin}>
          <label htmlFor="login-email">Email address</label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && <p className="error" role="alert">{error}</p>}

          <button className="button button-primary auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Signing in..." : "Sign in"} <span aria-hidden="true">→</span>
          </button>
        </form>

          <p className="auth-switch">
            New to StreamSync?{" "}
            <Link to="/register">Create an account</Link>
          </p>
        </section>
      </main>
    </div>
  );
}

export default Login;