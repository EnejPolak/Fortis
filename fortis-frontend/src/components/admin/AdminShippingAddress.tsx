import { AdminCopyAddressButton } from "@/components/admin/AdminCopyAddressButton";
import {
  formatCountryLabel,
  formatOrderShippingAddressForCopy,
  formatPostalCity,
  isCompleteOrderShippingAddress,
  parseOrderShippingAddress,
} from "@/lib/commerce/shipping-address";

export function AdminShippingAddress({
  fulfillment,
  shippingAddress,
  fallbackFullName,
  fallbackPhone,
}: {
  fulfillment: string;
  shippingAddress: unknown;
  fallbackFullName?: string | null;
  fallbackPhone?: string | null;
}) {
  if (fulfillment !== "delivery") return null;

  const address = parseOrderShippingAddress(shippingAddress);
  const complete = isCompleteOrderShippingAddress(address);
  const fullName = address?.fullName || fallbackFullName?.trim() || "";
  const phone = address?.phone || fallbackPhone?.trim() || "";
  const copyText = address
    ? formatOrderShippingAddressForCopy(address, {
        fullName: fallbackFullName,
        phone: fallbackPhone,
      })
    : "";

  return (
    <section className="admin-section">
      <h2 className="admin-section-title">Naslov za dostavo</h2>
      {!complete ? (
        <p className="admin-banner admin-banner--error" role="alert">
          Naslov za dostavo na tem naročilu manjka ali ni popoln.
        </p>
      ) : null}
      {address ? (
        <dl className="admin-dl">
          {fullName ? (
            <div>
              <dt>Ime in priimek</dt>
              <dd>{fullName}</dd>
            </div>
          ) : null}
          {address.line1 ? (
            <div>
              <dt>Ulica in hišna številka</dt>
              <dd>{address.line1}</dd>
            </div>
          ) : null}
          {address.line2 ? (
            <div>
              <dt>Dodatni naslov</dt>
              <dd>{address.line2}</dd>
            </div>
          ) : null}
          {address.postalCode || address.city ? (
            <div>
              <dt>Poštna številka in kraj</dt>
              <dd>{formatPostalCity(address.postalCode, address.city)}</dd>
            </div>
          ) : null}
          {address.country ? (
            <div>
              <dt>Država</dt>
              <dd>{formatCountryLabel(address.country)}</dd>
            </div>
          ) : null}
          {phone ? (
            <div>
              <dt>Telefonska številka</dt>
              <dd>{phone}</dd>
            </div>
          ) : null}
          <div>
            <dt>Ponudnik dostave</dt>
            <dd>Pošta Slovenije</dd>
          </div>
        </dl>
      ) : (
        <dl className="admin-dl">
          <div>
            <dt>Ponudnik dostave</dt>
            <dd>Pošta Slovenije</dd>
          </div>
        </dl>
      )}
      {copyText ? <AdminCopyAddressButton text={copyText} /> : null}
    </section>
  );
}
