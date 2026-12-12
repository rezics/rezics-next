import type { ReactNode } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Separator } from '@rezics/ui/shadcn/separator';
import { OverviewSection } from '../../../features/pages/overview-section';
import northSill from '../../zones/encyclopedia/the-siltglass-meridian/north-sill.webp?url';
import archiveExterior from '../../zones/encyclopedia/the-siltglass-meridian/siltglass-header.webp?url';
import harbour from '../../../zones/previews/art/harbour.webp?url';
import framecastSources from '../../../zones/previews/art/framecast-sources.webp?url';
import framecastWorkspace from '../../../zones/previews/art/framecast-workspace.webp?url';
import lanternRoom from './media/lantern-room.webp?url';
import { ReferenceGallery, type GalleryItems } from './gallery';

function SectionExample({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article lang="en" className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-foreground sm:px-8 sm:py-12">
      <header className="space-y-2">
        <p className="text-sm text-muted-foreground">Storybook example · Fictional data</p>
        <h1 className="text-3xl font-semibold tracking-tight text-balance">{title}</h1>
      </header>
      <Separator />
      {children}
    </article>
  );
}

function Facts({ rows }: { rows: readonly (readonly [label: string, value: ReactNode])[] }) {
  return (
    <dl className="divide-y text-sm">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(7rem,1fr)_minmax(0,2fr)] sm:gap-4"
        >
          <dt className="font-medium">{label}</dt>
          <dd className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function BookLiteraryContext() {
  return (
    <SectionExample title="The Bellmaker’s Margin">
      <OverviewSection headingId="reference-awards" title="Literary awards">
        <Facts
          rows={[
            ['2021 · Morrow Quay Book Prize', 'Winner, debut fiction'],
            ['2020 · Reedlight Readers’ Medal', 'Shortlisted, historical fiction'],
          ]}
        />
      </OverviewSection>
      <OverviewSection headingId="reference-setting" title="Story setting">
        <Facts
          rows={[
            ['Place', 'Rillhaven, an island town built around its bell foundries'],
            ['Period', 'The winter of 1894, during the last ferry closure'],
          ]}
        />
      </OverviewSection>
    </SectionExample>
  );
}

const screenMedia = [
  {
    kind: 'image',
    label: 'Archive still',
    alt: 'The Siltglass Archive tower surrounded by waves',
    src: archiveExterior,
    width: 1000,
    height: 400,
  },
  {
    kind: 'image',
    label: 'North Sill still',
    alt: 'The North Sill tide station seen from the muddy shore',
    src: northSill,
    width: 1440,
    height: 960,
  },
  {
    kind: 'external',
    label: 'Teaser example on YouTube',
    href: 'https://www.youtube.com/watch?v=HOfdboHvshg',
  },
] satisfies GalleryItems;

export function ScreenProductionDetails() {
  return (
    <SectionExample title="The Siltglass Meridian">
      <OverviewSection headingId="reference-screen-media" title="Stills and teaser">
        <ReferenceGallery items={screenMedia} ratio="16:9" />
      </OverviewSection>
      <Separator />
      <div className="grid gap-8 md:grid-cols-2">
        <OverviewSection headingId="reference-screen-production" title="Production details">
          <Facts
            rows={[
              ['Filming location', 'Bracken Reach tidal station, exterior'],
              ['Set', 'Ward Quay Stage 2, archive interiors'],
              ['Awards', '2025 Lowwater Film Week · Production design winner'],
            ]}
          />
          <NativeDisclosure label="Technical specifications">
            <Facts
              rows={[
                ['Capture format', 'Super 16'],
                ['Aspect ratio', '1.66:1'],
                ['Sound mix', 'Stereo'],
                ['Exhibition format', '2K Digital Cinema Package'],
              ]}
            />
          </NativeDisclosure>
        </OverviewSection>
        <OverviewSection headingId="reference-screen-box-office" title="Box office">
          <Facts
            rows={[
              ['Opening weekend', 'USD 18,400 across six cinemas'],
              ['Total theatrical gross', 'USD 126,500'],
            ]}
          />
        </OverviewSection>
      </div>
      <Separator />
      <OverviewSection headingId="reference-screen-trivia" title="Trivia">
        <p className="text-sm">
          The tide recorder on the set used a clockwork arm built by the props team. Its paper rolls held a full day of
          readings.
        </p>
        <NativeDisclosure label="Reveal ending trivia">
          The tide sheet in the final shot repeats the opening scene’s readings in reverse.
        </NativeDisclosure>
      </OverviewSection>
    </SectionExample>
  );
}

const gameMedia = [
  {
    kind: 'image',
    label: 'Lantern room screenshot',
    alt: 'An apprentice keeper looks out from the lighthouse lantern room at the departing ferry',
    src: lanternRoom,
    width: 960,
    height: 540,
  },
  {
    kind: 'external',
    label: 'Trailer example on YouTube',
    href: 'https://www.youtube.com/watch?v=H1Lo7PlTGBk',
  },
  {
    kind: 'image',
    label: 'Key art',
    alt: 'A lighthouse casts an amber beam over a ferry as it approaches the harbour at dusk',
    src: harbour,
    width: 512,
    height: 512,
  },
] satisfies GalleryItems;

export function GameMediaAndRequirements() {
  return (
    <SectionExample title="Harbour Lights">
      <OverviewSection headingId="reference-game-media" title="Game media">
        <ReferenceGallery items={gameMedia} ratio="16:9" />
      </OverviewSection>
      <Separator />
      <OverviewSection headingId="reference-game-requirements" title="System requirements">
        <p className="text-sm text-muted-foreground">Linux desktop build</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-3">
            <h3 className="font-semibold">Minimum</h3>
            <Facts
              rows={[
                ['Processor', '64-bit dual-core'],
                ['Memory', '4 GB RAM'],
                ['Graphics', 'OpenGL 3.3 compatible'],
                ['Storage', '3 GB available'],
              ]}
            />
          </div>
          <div className="space-y-3">
            <h3 className="font-semibold">Recommended</h3>
            <Facts
              rows={[
                ['Processor', '64-bit quad-core'],
                ['Memory', '8 GB RAM'],
                ['Graphics', 'Vulkan 1.2 compatible'],
                ['Storage', '3 GB available on SSD'],
              ]}
            />
          </div>
        </div>
      </OverviewSection>
    </SectionExample>
  );
}

const softwareMedia = [
  {
    kind: 'image',
    label: 'Workspace screenshot',
    alt: 'Framecast workspace with a camera preview and recording controls',
    src: framecastWorkspace,
    width: 1000,
    height: 600,
  },
  {
    kind: 'image',
    label: 'Sources screenshot',
    alt: 'Framecast source configuration with camera, microphone and window capture inputs',
    src: framecastSources,
    width: 1000,
    height: 600,
  },
] satisfies GalleryItems;

export function SoftwareInstallationAndPermissions() {
  return (
    <SectionExample title="Framecast">
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <OverviewSection headingId="reference-software-gallery" title="Screenshots">
          <ReferenceGallery items={softwareMedia} ratio="5:3" />
        </OverviewSection>
        <OverviewSection headingId="reference-software-install" title="Installation">
          <Facts
            rows={[
              ['Package', 'Flatpak · app.example.Framecast'],
              ['Architecture', 'x86-64 and ARM64'],
              ['Download', '48 MiB'],
              ['Installed size', '112 MiB'],
            ]}
          />
          <NativeDisclosure label="Manual installation">
            <p className="mb-2">Install the example bundle from its download directory.</p>
            <p className="rounded-md bg-muted px-3 py-2">
              <code>flatpak install --user ./framecast-2.4.0.flatpak</code>
            </p>
          </NativeDisclosure>
        </OverviewSection>
      </div>
      <Separator />
      <div className="grid gap-8 md:grid-cols-2">
        <OverviewSection headingId="reference-software-release" title="Version and license">
          <Facts
            rows={[
              ['Current version', '2.4.0'],
              ['License', 'MPL-2.0'],
            ]}
          />
          <NativeDisclosure label="Changes in 2.4.0">
            Recordings now resume after a capture source disconnects. Each scene can keep its own microphone level.
          </NativeDisclosure>
        </OverviewSection>
        <OverviewSection headingId="reference-software-permissions" title="Permissions and requirements">
          <p className="text-sm">Linux desktop with PipeWire screen capture and 4 GB of memory.</p>
          <NativeDisclosure label="View package permissions">
            <Facts
              rows={[
                ['Screen and microphone', 'Asks you to choose which sources to share for each session'],
                ['File access', 'Saves recordings to folders you select'],
                ['Network', 'Used to send a live stream to a destination you configure'],
              ]}
            />
          </NativeDisclosure>
        </OverviewSection>
      </div>
    </SectionExample>
  );
}
