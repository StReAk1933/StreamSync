import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import Brand from "../components/Brand";
import { API_URL } from "../services/api";

function Register() {
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      await axios.post(
        `${API_URL}/api/auth/register`,
        {
          name,
          email,
          password,
        }
      );

      navigate("/login");
    } catch (error) {
      setError(
        error.response?.data?.message || "Registration failed"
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
            <span className="eyebrow">GET STARTED</span>
            <h2>Create your account</h2>
            <p>Make a little space for better conversations.</p>
          </div>

          <form onSubmit={handleRegister}>
          <label htmlFor="register-name">Your name</label>
          <input
            id="register-name"
            type="text"
            autoComplete="name"
            placeholder="How should we call you?"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <label htmlFor="register-email">Email address</label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label htmlFor="register-password">Password</label>
          <input
            id="register-password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 6 characters"
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && <p className="error" role="alert">{error}</p>}

          <button className="button button-primary auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Creating account..." : "Create account"} <span aria-hidden="true">→</span>
          </button>
        </form>

          <p className="auth-switch">
            Already have an account?{" "}
            <Link to="/login">Sign in</Link>
          </p>
        </section>
      </main>
    </div>
  );
}

export default Register;