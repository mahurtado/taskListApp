import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { KeyRound, Shield, AlertCircle } from "lucide-react";

export const Login: React.FC = () => {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { loginWithOIDC } = useAuth();
  const navigate = useNavigate();

  const handleOIDCLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      await loginWithOIDC();
      navigate("/dashboard");
    } catch (err: any) {
      console.error("OIDC error:", err);
      setError(err.message || "Keycloak OIDC sign in failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        
        {/* Header Branding */}
        <div className="text-center mb-8">
          <div className="inline-flex p-3 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 shadow-xl shadow-indigo-500/25 text-white mb-4">
            <Shield className="w-8 h-8" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-100 tracking-tight">
            My To Do List
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Sign in to manage your tasks
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          
          {/* Error Alert */}
          {error && (
            <div className="mb-6 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* Keycloak OIDC Provider Button Only */}
          <div>
            <button
              onClick={handleOIDCLogin}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 px-4 py-3.5 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold rounded-xl shadow-lg shadow-indigo-500/20 transition-all disabled:opacity-50 group"
            >
              <KeyRound className="w-5 h-5 text-indigo-200 group-hover:scale-110 transition-transform" />
              <span>Sign in with Keycloak OIDC</span>
            </button>
          </div>

        </div>
      </div>
    </div>
  );
};
