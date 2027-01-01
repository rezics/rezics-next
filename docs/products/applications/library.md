---
title: "REZICS Library"
description: "Keep a personal or team library across devices and choose what opens here."
---

Save **REZICS Next → Web** once. Your teammate can follow that reference in a task, open
their own checkout and keep a separate review worktree. On a phone the same reference can
lead to the repository online. Moving a folder changes one local choice. Everyone keeps
the same project.

## One desktop library

Open **Library** to see the cover grid or list. Choose **All** to put a project next to a
game and an installed tool. Switch to **Games**, **Work** or your own [workspace](../../capabilities/launcher/workspaces.md)
to change the selection. Search, sort and switch layouts here. The same shelf works offline.
Connecting an account adds personal items and lets you choose a team.

Choose the action on a card to play, open a folder, visit a game online or link a copy on
this device. Open the card itself for details. A game keeps its versions, mods, reading journal
and saves. A project keeps its repositories, components and choice of worktree. Returning
restores the same shelf. [Launcher](launcher.md) supplies installation and execution inside
these actions. It has no separate destination.

**Add to library** offers a new definition or a search for a game. Browse private shelves,
owned copies, Collections and the public Catalogue there. Only a deliberate save adds a
definition. Importing a local installation needs neither a public match nor an account.
Web also offers [personal shelves](../personal/library.md). See [release scope](../scope.md)
for availability.

## Use a controller

With Library in focus, press and release a button on a standard mapped controller.
Use the D-pad or left stick to move between controls. **LB/RB** changes areas.
Use **A** to select and **B** to dismiss a dialog or return to your shelf.
Left and right adjust numeric fields, choices and tabs. Release the controls after
reconnecting or switching windows to resume from the current focus.

Open **Menu → Settings → Controller** for the detected device, Library version,
hardware verification status, button swap and 125% controls. Use **Task Hub**
for transfers and **Saves** in game details to review a backup before restoring.
Review [Overlay requirements](overlay.md#open-the-panel) before starting a game.
System file pickers, text entry, external clients and sign-in can require other input.
Device support remains unverified until a specific controller and build pass
[Windows qualification](../../../apps/library/windows-qualification.md).

## Start with a name or folder

Keep a project, repository, game, application, book, asset or another named resource.
A public Catalogue match is optional. Choose a personal or team destination before
sharing a definition. Keep a private project independent even when it links to a public
work. Saving the link publishes nothing.

In **Library** on the desktop, use **Add to library → New resource** to start with a name.
When viewing all sources, creation defaults to **This device**. Choose **Change destination**
for your account or a team you manage. Only the definition travels with that choice.

Use **Find by → Folder** to start from a checkout. Pick a location once to see what uses
it. If you find the right project, open its target. Otherwise, keep the folder offered
while you choose an existing project or create one. Review the device link separately.

For a team project, create a **Repository** in the team library. It starts with a
**Checkout** target. In a **Project** in the same library, choose **Add target**.
Select **Folder**, name the component and choose **Use a repository**. Select the
repository and enter the component's **Path in repository**.
For example, Web uses `apps/web` and Kernel uses `services/kernel`. Choose **Keep target**
for each component and save the project. Two projects can use the same repository.

On a new computer, associate the checkout once. A partial checkout might have only Web.
You can also choose just a component folder, including one without Git. That choice gives
no access to its parent. On the shelf, a project with a direct Web link shows **Web linked**.
Open the project to see **Linked here** beside each directly associated component.
Choose a target to check the current location, including inherited checkouts. Sharing the
project leaves each member in charge of their own folders, tools and worktree selection.

## Share a destination

1. On the Web, open **My Library → Resources**. On the desktop, use **All → Library filters → Items**
   to choose the personal or team source. Team members can read a project and choose their own
   folders. A team owner can change its definition.
2. To share a personal project with a team, review the project and select the team.
   Choose each repository in the team library or detach the component. The copy has
   its own identity. Its members never receive your device links.
3. Open a component and copy its link. A live link follows edits. A pinned link stops
   when the definition changes. A personal link needs the same account and a device
   link stays in the local profile. A team link needs current membership.
4. On another computer, open **Find by → Library link** and paste the link. Choose the
   checkout, just that folder or a worktree. Pin the project in
   [Workspaces](../../capabilities/launcher/workspaces.md#keep-a-project-nearby) for quick access.

To find every project that uses a repository, open **See where used** on the desktop
or **Used by** on the Web. Choose a component to go directly to it. Review the remaining
references before deleting a repository.

An [assistant](../../../apps/library/resources.md) can start in a folder and find the projects that use it. From a name it can
find candidate locations and propose the reverse association. Review an uncertain match,
select the desired worktree and reopen that same component. If an old path now contains a
different checkout, locate the original or choose a replacement. Removing the association
leaves the files intact.

## Keep a game of your own

Choose **Add to library → New resource**, select **Game** and give it a private name.
Choose **Add target** and select what the name should open.

- For **Roblox game**, enter the official game URL. Two games can use the same Player.
  **Open Roblox** opens the game's page. Roblox handles access and joining.
  Opening the page records no playtime.
- For a custom Minecraft game, add **Minecraft instance** for the environment and
  **Minecraft world** for the save. Another computer can have the right mod pack
  without that world. Choose the exact [instance](../../capabilities/launcher/minecraft.md)
  and [world](../../capabilities/launcher/saves.md) on each device.

Choose **Keep target** after each entry, then **Create resource**. A Catalogue link is optional.
To start with a public title, use [Find a game → Catalogue](../../capabilities/launcher/library-sources.md#start-with-a-catalogue-game)
and save the match to this device or your account.

Choose the exact installation for version selection, play, mods or recovery.
[Compare the copies of Harbor Pilot](https://storybook.rezics.dev/library/?path=/story/library-installed-games--same-title).
Check the provider and game number before you confirm which copy to run. Keep the
saved game, history and other copies when one installation goes away.

[Resource identity and device bindings](../../architecture/library.md) ·
[Agent operations](../../architecture/agent-native.md) · [Acceptance](../../areas/library.md)
