import { useEffect } from "react";
import { useAuthStore } from "./store/useAuthStore";
import { LoginPage } from "./pages/LoginPage";
import { Planner } from "./pages/Planner";
import { ChangePasswordPage } from "./pages/ChangePasswordPage";

function App() {
  const role = useAuthStore((s) => s.role);
  const hydrated = useAuthStore((s) => s.hydrated);
  const hydrate = useAuthStore((s) => s.hydrate);
  const mustChangePassword = useAuthStore((s) => s.mustChangePassword);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  if (!hydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-sm text-gray-400">
        Загрузка…
      </div>
    );
  }

  if (role === null) {
    return <LoginPage />;
  }

  if (mustChangePassword) {
    return <ChangePasswordPage />;
  }

  return <Planner />;
}

export default App;
