import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileText, ArrowRight } from "lucide-react";

export default function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const result = await login(email, password);
    if (!result.success) setError(result.error);
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex" style={{ fontFamily: "var(--font-body)" }}>
      {/* Left - Branding */}
      <div className="hidden lg:flex lg:w-1/2 bg-[var(--ink)] text-white flex-col justify-between p-12">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[var(--blue-primary)] flex items-center justify-center">
            <FileText className="w-5 h-5 text-white" />
          </div>
          <span className="text-xl font-medium tracking-tight" style={{ fontFamily: "var(--font-heading)" }}>
            SignForge
          </span>
        </div>
        <div>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl leading-tight mb-6" style={{ fontFamily: "var(--font-heading)" }}>
            Sign, edit &<br />transform your<br />documents.
          </h1>
          <p className="text-base text-gray-400 max-w-md">
            Professional PDF editing and electronic signatures. Add text, draw, highlight, merge documents, and sign with confidence.
          </p>
        </div>
        <p className="text-xs text-gray-600">SignForge &mdash; Secure document workflows</p>
      </div>

      {/* Right - Form */}
      <div className="flex-1 flex items-center justify-center p-8 bg-[var(--surface)]">
        <div className="w-full max-w-sm animate-fade-in">
          <div className="lg:hidden flex items-center gap-3 mb-10">
            <div className="w-9 h-9 rounded-lg bg-[var(--blue-primary)] flex items-center justify-center">
              <FileText className="w-4 h-4 text-white" />
            </div>
            <span className="text-lg font-medium" style={{ fontFamily: "var(--font-heading)" }}>SignForge</span>
          </div>

          <h2 className="text-2xl font-medium mb-1" style={{ fontFamily: "var(--font-heading)" }}>Welcome back</h2>
          <p className="text-sm text-[var(--ink-muted)] mb-8">Sign in to continue editing your documents</p>

          <form onSubmit={handleSubmit} className="space-y-5" data-testid="login-form">
            {error && (
              <div className="bg-[var(--red-light)] text-[var(--red-signal)] text-sm px-4 py-3 rounded-lg border border-red-200" data-testid="login-error">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm font-medium">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                data-testid="login-email-input"
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm font-medium">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                data-testid="login-password-input"
                className="h-11"
              />
            </div>
            <Button
              type="submit"
              disabled={loading}
              data-testid="login-submit-btn"
              className="w-full h-11 bg-[var(--blue-primary)] hover:bg-[var(--blue-hover)] text-white font-medium rounded-lg transition-colors"
            >
              {loading ? "Signing in..." : "Sign in"}
              {!loading && <ArrowRight className="w-4 h-4 ml-2" />}
            </Button>
          </form>

          <p className="text-sm text-center text-[var(--ink-muted)] mt-6">
            Don't have an account?{" "}
            <Link to="/register" className="text-[var(--blue-primary)] font-medium hover:underline" data-testid="go-to-register-link">
              Create one
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
