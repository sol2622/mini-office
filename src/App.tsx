import { useState } from "react";
import { EntryScreen } from "./components/EntryScreen";
import { CharacterCreator } from "./components/CharacterCreator";
import { Office } from "./components/Office";
import { clearProfile, loadProfile, saveProfile, type GuestProfile } from "./storage";

type Screen =
  | { kind: "entry" }
  | { kind: "create"; name: string; editing: boolean }
  /** 이름이 겹쳐 거절됐을 때: 저장된 미니미는 그대로 두고 이름만 다시 받아요 */
  | { kind: "rename"; taken: string }
  | { kind: "office" };

export default function App() {
  const [profile, setProfile] = useState<GuestProfile | null>(() => loadProfile());
  // 저장된 게스트 프로필이 있으면 바로 오피스로
  const [screen, setScreen] = useState<Screen>(() => (loadProfile() ? { kind: "office" } : { kind: "entry" }));

  if (screen.kind === "entry" || !profile && screen.kind === "office") {
    return <EntryScreen onGuest={(name) => setScreen({ kind: "create", name, editing: false })} />;
  }
  if (screen.kind === "rename" && profile) {
    return (
      <EntryScreen
        rename={{ taken: screen.taken, avatar: profile.avatar }}
        onGuest={(name) => {
          const next = { name, avatar: profile.avatar };
          saveProfile(next);
          setProfile(next);
          setScreen({ kind: "office" });
        }}
      />
    );
  }
  if (screen.kind === "create") {
    return (
      <CharacterCreator
        name={screen.name}
        initial={screen.editing ? profile?.avatar : undefined}
        editing={screen.editing}
        onBack={() => setScreen(screen.editing ? { kind: "office" } : { kind: "entry" })}
        onSave={(p) => {
          saveProfile(p);
          setProfile(p);
          setScreen({ kind: "office" });
        }}
      />
    );
  }
  return (
    <Office
      profile={profile!}
      onEdit={() => setScreen({ kind: "create", name: profile!.name, editing: true })}
      onLogout={() => {
        clearProfile();
        setProfile(null);
        setScreen({ kind: "entry" });
      }}
      onRename={(taken) => setScreen({ kind: "rename", taken })}
    />
  );
}
