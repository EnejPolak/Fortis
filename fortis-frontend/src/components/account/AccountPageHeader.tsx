export function AccountPageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="account-page-header">
      <div className="account-page-header-text">
        <h1 className="account-page-title">{title}</h1>
        {description ? (
          <p className="account-page-desc">{description}</p>
        ) : null}
      </div>
      {action ? <div className="account-page-header-action">{action}</div> : null}
    </header>
  );
}
