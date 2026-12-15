import { type App, type Plugin, PluginSettingTab, type SettingDefinitionItem } from "obsidian";
import type { CardForm, CardSettings } from "./cards.ts";

export interface SettingsHost extends Plugin {
  settings: CardSettings;
  saveSettings(settings: CardSettings): Promise<void>;
  clearCache(): Promise<void>;
}

const FORMS: Record<CardForm, string> = { full: "Full", list: "List" };

/** The settings tab, declared so its settings show in Obsidian's settings search. */
export class CardSettingTab extends PluginSettingTab {
  private readonly host: SettingsHost;

  constructor(app: App, host: SettingsHost) {
    super(app, host);
    this.host = host;
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    const { folders } = this.host.settings;
    return [
      {
        type: "list",
        heading: "Folders of cards",
        emptyState: "No folder: only lines marked with <!-- card --> are cards.",
        items: folders.map((_, i) => ({
          name: "Folder",
          desc: "In a note under this folder, every titled link-only line is a card.",
          control: { type: "folder", key: `folder:${i}` },
        })),
        // The list is read again here, since a folder typed in since the last
        // update is saved without redrawing these definitions.
        onDelete: (i) =>
          void this.saveFolders(this.host.settings.folders.filter((_, j) => j !== i)),
        addItem: {
          name: "Add a folder",
          action: () => void this.saveFolders([...this.host.settings.folders, ""]),
        },
      },
      {
        name: "Form of marked cards",
        desc: "The form of a card for a line marked with <!-- card -->, wherever it is.",
        control: { type: "dropdown", key: "markedForm", options: FORMS },
      },
      {
        name: "Form of cards in the folders",
        desc: "The form of a card for an unmarked line in one of the folders above.",
        control: { type: "dropdown", key: "folderForm", options: FORMS },
      },
      {
        name: "Clear the cache",
        desc: "Clears what the cards fetched on this device, so each fetches its link again.",
        action: () => void this.host.clearCache(),
      },
    ];
  }

  override getControlValue(key: string): unknown {
    const { settings } = this.host;
    const folder = /^folder:(\d+)$/.exec(key)?.[1];
    if (folder !== undefined) return settings.folders[Number(folder)] ?? "";
    if (key === "markedForm") return settings.markedForm;
    if (key === "folderForm") return settings.folderForm;
    return undefined;
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    const { settings } = this.host;
    const text = typeof value === "string" ? value : "";
    const folder = /^folder:(\d+)$/.exec(key)?.[1];
    if (folder !== undefined) {
      const folders = [...settings.folders];
      folders[Number(folder)] = text;
      await this.host.saveSettings({ ...settings, folders });
    } else if (key === "markedForm" || key === "folderForm") {
      await this.host.saveSettings({ ...settings, [key]: text === "list" ? "list" : "full" });
    }
  }

  private async saveFolders(folders: string[]): Promise<void> {
    await this.host.saveSettings({ ...this.host.settings, folders });
    this.update();
  }
}
