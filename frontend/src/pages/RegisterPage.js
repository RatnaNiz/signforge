import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileText, ArrowRight } from "lucide-react";

export default function RegisterPage() {
  const { register } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }
    setLoading(true);
    const result = await register(email, password, name);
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
            Your documents,<br />professionally<br />signed.
          </h1>
          <p className="text-base text-gray-400 max-w-md">
            Create your free account and start editing PDFs, adding signatures, and managing documents in seconds.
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

          <h2 className="text-2xl font-medium mb-1" style={{ fontFamily: "var(--font-heading)" }}>Create account</h2>
          <p className="text-sm text-[var(--ink-muted)] mb-8">Get started with free PDF editing & signatures</p>

          <form onSubmit={handleSubmit} className="space-y-5" data-testid="register-form">
            {error && (
              <div className="bg-[var(--red-light)] text-[var(--red-signal)] text-sm px-4 py-3 rounded-lg border border-red-200" data-testid="register-error">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="name" className="text-sm font-medium">Full Name</Label>
              <Input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="John Doe"
                required
                data-testid="register-name-input"
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email" className="text-sm font-medium">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                data-testid="register-email-input"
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
                placeholder="Min 6 characters"
                required
                data-testid="register-password-input"
                className="h-11"
              />
            </div>
            <Button
              type="submit"
              disabled={loading}
              data-testid="register-submit-btn"
              className="w-full h-11 bg-[var(--blue-primary)] hover:bg-[var(--blue-hover)] text-white font-medium rounded-lg transition-colors"
            >
              {loading ? "Creating account..." : "Create account"}
              {!loading && <ArrowRight className="w-4 h-4 ml-2" />}
            </Button>
          </form>

          <p className="text-sm text-center text-[var(--ink-muted)] mt-6">
            Already have an account?{" "}
            <Link to="/login" className="text-[var(--blue-primary)] font-medium hover:underline" data-testid="go-to-login-link">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
