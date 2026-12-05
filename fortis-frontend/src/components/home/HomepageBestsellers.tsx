import {
  getHomepageBestsellerCards,
} from "@/lib/catalog/homepage-bestsellers";
import { HomepageBestsellersClient } from "@/components/home/HomepageBestsellersClient";

export async function HomepageBestsellers() {
  const products = await getHomepageBestsellerCards();
  if (!products.length) return null;

  return <HomepageBestsellersClient products={products} />;
}
