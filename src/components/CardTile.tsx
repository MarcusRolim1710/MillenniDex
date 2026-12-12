import Link from 'next/link';

type Props = {
  href: string;
  name: string;
  image: string | null;
  subtitle?: string | null;
  price?: string;
  quantity?: number;
};

export function CardTile({ href, name, image, subtitle, price, quantity }: Props) {
  return (
    <Link href={href} className="group block">
      <div className="card-shine relative aspect-[59/86] overflow-hidden rounded-xl border border-line/90 bg-panel-2">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt={name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid h-full place-items-center text-[11px] text-muted">sem imagem</div>
        )}
        {quantity && quantity > 1 ? (
          <span className="absolute right-1.5 top-1.5 rounded-md bg-ink/90 px-1.5 py-0.5 text-[10px] font-bold text-gold ring-1 ring-gold/30">
            ×{quantity}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 line-clamp-1 text-[12px] font-medium text-white/90">{name}</p>
      {subtitle ? <p className="line-clamp-1 text-[10px] text-muted">{subtitle}</p> : null}
      {price ? <p className="mt-0.5 text-[11px] font-semibold text-gold">{price}</p> : null}
    </Link>
  );
}
