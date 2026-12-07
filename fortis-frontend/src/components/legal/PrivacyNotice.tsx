import Link from "next/link";

type PrivacyNoticeProps = {
  context: "register" | "checkout" | "stock-alert";
  className?: string;
};

/**
 * Short contextual privacy pointer — not a blanket GDPR checkbox.
 */
export function PrivacyNotice({ context, className }: PrivacyNoticeProps) {
  const text =
    context === "register"
      ? "Ob ustvarjanju računa obdelamo podatke za prijavo in upravljanje naročil. Podrobnosti:"
      : context === "checkout"
        ? "Podatke na blagajni uporabimo za izvedbo naročila in plačila. Podrobnosti:"
        : "E-pošto uporabimo le za obvestilo o zalogi tega izdelka — ne za e-novice. Podrobnosti:";

  return (
    <p className={className ?? "privacy-notice"}>
      {text}{" "}
      <Link href="/politika-zasebnosti">politika zasebnosti</Link>
      {context === "checkout" ? (
        <>
          {" "}
          · <Link href="/piskotki">piškotki</Link>
        </>
      ) : null}
      .
    </p>
  );
}
