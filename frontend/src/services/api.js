import { listingsAPI } from '../api/listings';
import { authAPI } from '../api/auth';
import { CONDITION_LABELS } from '../data/listingConstants';

const formatRelativeTime = (isoString) => {
  if (!isoString) return 'Recently';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Recently';

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return 'Just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

export const mapListingToProduct = (listing) => {
  if (!listing) return null;
  const price = listing.price !== null && listing.price !== undefined ? Number(listing.price) : null;
  const rentalPrice =
    listing.rental_price !== null && listing.rental_price !== undefined ? Number(listing.rental_price) : null;
  const deposit =
    listing.security_deposit !== null && listing.security_deposit !== undefined
      ? Number(listing.security_deposit)
      : null;

  return {
    id: listing.id,
    title: listing.title,
    description: listing.description,
    category: listing.category,
    condition: listing.condition || '',
    conditionLabel: listing.condition_display || CONDITION_LABELS[listing.condition] || '',
    pickup_location: listing.pickup_location || '',
    pickupLocation: listing.pickup_location || '',
    type: listing.listing_type,
    listing_type: listing.listing_type,
    price,
    rentalPrice,
    rental_price: rentalPrice,
    deposit,
    security_deposit: deposit,
    status: listing.status,
    seller_id: listing.seller_id,
    seller: listing.seller_username,
    seller_username: listing.seller_username,
    seller_verified: Boolean(listing.seller_verified),
    seller_university: listing.seller_university || null,
    phone_contact_available: Boolean(listing.phone_contact_available),
    show_phone_number: listing.show_phone_number,
    image_url: listing.image_url || null,
    images: listing.image_url ? [listing.image_url] : [],
    campus: 'Campus Marketplace',
    postedAt: formatRelativeTime(listing.created_at),
    created_at: listing.created_at,
    updated_at: listing.updated_at,
  };
};

export const api = {
  getProducts: async (params = {}, options = {}) => {
    const data = await listingsAPI.getListings(params, options);
    const rawItems = Array.isArray(data)
      ? data
      : Array.isArray(data?.results)
        ? data.results
        : [];
    const results = rawItems.map(mapListingToProduct).filter(Boolean);
    return {
      count: typeof data?.count === 'number' && Number.isFinite(data.count) ? data.count : results.length,
      next: data?.next ?? null,
      previous: data?.previous ?? null,
      results,
    };
  },
  getProduct: async (id) => {
    const listing = await listingsAPI.getListing(id);
    return mapListingToProduct(listing);
  },
  getPublicSeller: async (sellerId, options = {}) => {
    return authAPI.getPublicSeller(sellerId, options);
  },
};
