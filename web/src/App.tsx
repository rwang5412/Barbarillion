import { GameShell } from "./components/GameShell";
import { useGame } from "./useGame";

// One app. The two looks, Beach and Campus, are worlds inside the same shell
// (src/worlds), so every rule and every screen is shared between them.
export default function App() {
  return <GameShell game={useGame()} />;
}
