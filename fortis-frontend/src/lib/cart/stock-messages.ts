import { unitCountLabel, unitWord } from "@/lib/sl-plural";

/** When no further units can be added because cart already holds all stock. */
export function stockAlreadyInCartMessage(inCart: number, max: number): string {
  if (max === 1 && inCart >= 1) {
    return "Edini razpoložljivi kos je že v tvoji košarici.";
  }
  return `V košarici je že ${unitCountLabel(inCart)} (največ ${unitCountLabel(max)}).`;
}

/** When the requested add exceeds remaining addable units — cart unchanged. */
export function stockCannotAddRequestedMessage(opts: {
  requested: number;
  remaining: number;
  inCart: number;
  max: number;
}): string {
  const { remaining, inCart } = opts;
  if (remaining <= 0) {
    return stockAlreadyInCartMessage(inCart, opts.max);
  }
  if (inCart <= 0) {
    return `Na zalogi je ${unitCountLabel(remaining)}. Izberi manjšo količino.`;
  }
  return `V košarici imaš že ${unitCountLabel(inCart)}. Dodaš lahko še ${remaining} ${unitWord(remaining)}.`;
}
