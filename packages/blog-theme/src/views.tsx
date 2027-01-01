import { isBlogUrl, parseBlogTheme, type PublisherPage } from '@rezics/blog';
import type { ReactNode } from 'react';
import { Listing, Reading } from './entries.tsx';
import { palette } from './palette.ts';
import type { BlogTheme, BlogViewProps } from './types.ts';

/** Keep the Page's visual settings local, including in an embedded design preview. */
export function BlogFrame({ page, children }: Pick<BlogViewProps, 'page'> & { children: ReactNode }) {
  const theme = parseBlogTheme(page.theme);
  return (
    <div
      className="rezics-blog"
      data-design={theme.theme}
      data-font={theme.font}
      data-measure={theme.measure}
      data-listing={theme.listing}
      data-header={theme.header}
      data-cover={theme.cover}
      style={palette(theme)}
    >
      {children}
    </div>
  );
}

function Identity({ page, homeHref, view, navigation, actions }: BlogViewProps) {
  const Title = view.kind === 'article' || (view.kind === 'archive' && view.heading) ? 'div' : 'h1';
  return (
    <header className="blog-header">
      <Title className="blog-name" lang={page.language}>
        <a href={homeHref} aria-current={view.kind === 'home' ? 'page' : undefined}>
          {isBlogUrl(page.avatarUrl) && (
            <img className="blog-avatar" src={page.avatarUrl} alt="" referrerPolicy="no-referrer" />
          )}
          <bdi>{page.name}</bdi>
        </a>
      </Title>
      {navigation && <nav className="blog-navigation">{navigation}</nav>}
      {actions && <div className="blog-actions">{actions}</div>}
    </header>
  );
}

function Introduction({ page }: { page: PublisherPage }) {
  const image = page.theme.cover !== 'hidden' && isBlogUrl(page.coverUrl) && page.coverUrl;
  if (!image && !page.description) return null;
  return (
    <div className="blog-intro" lang={page.language}>
      {image && <img src={image} alt="" referrerPolicy="no-referrer" />}
      {page.description && <p dir="auto">{page.description}</p>}
    </div>
  );
}

function CuratedLinks({ page }: { page: PublisherPage }) {
  if (!page.theme.links.length) return null;
  return (
    <ul className="blog-links" lang={page.language}>
      {page.theme.links.map(({ label, href }, i) => (
        <li key={i}>
          <a href={href} rel="ugc nofollow noreferrer">
            <bdi>{label}</bdi>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Keep the entire reading column in an independently authored outer layout. */
export function BlogContents(props: BlogViewProps) {
  const { page, view } = props;
  if (view.kind === 'article') return <Reading host={props} view={view} />;
  const sections = view.kind === 'home' ? page.theme.home : (['posts'] as const);
  return (
    <>
      {sections.map((section) => {
        if (section === 'intro') return <Introduction key={section} page={page} />;
        if (section === 'links') return <CuratedLinks key={section} page={page} />;
        return <Listing key={section} host={props} view={view} />;
      })}
    </>
  );
}

export function BlogView({ design, ...props }: BlogViewProps & { design?: BlogTheme }) {
  if (design) return <design.View {...props} />;
  return (
    <BlogFrame page={props.page}>
      <div className="blog-layout">
        <Identity {...props} />
        <div className="blog-content">
          <BlogContents {...props} />
        </div>
        {props.footer && <footer className="blog-footer">{props.footer}</footer>}
      </div>
    </BlogFrame>
  );
}
