/** 관리자 모드에서만 보이는 멤버 삭제·강퇴 버튼 */
export function MemberAdminActions({ name, online, onKick, onDelete }: { name: string; online: boolean; onKick: (name: string) => void; onDelete: (name: string) => void }) {
  return (
    <span className="member-admin">
      <button type="button" className="member-admin-btn" data-testid="member-delete" onClick={() => onDelete(name)} aria-label={name + " 삭제"}>
        삭제
      </button>
      <button type="button" className="member-admin-btn kick" data-testid="member-kick" disabled={!online} onClick={() => onKick(name)} aria-label={name + " 강퇴"} title={online ? undefined : "접속 중이 아니에요"}>
        강퇴
      </button>
    </span>
  );
}
