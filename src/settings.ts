import { App, PluginSettingTab, Setting } from 'obsidian';
import TimeTrackingPlugin from './main';

export interface TimeTrackingPluginSettings {
	timeTrackingSectionName: string;
	dailyNotePath: string;
	sickLeaveUnfiledPrefix: string;
	sickLeaveFiledPrefix: string;
	vacationLeaveUnfiledPrefix: string;
	vacationLeaveFiledPrefix: string;
	ignoreLinePrefix: string;
	debugMode: boolean;
}

export const DEFAULT_SETTINGS: TimeTrackingPluginSettings = {
	timeTrackingSectionName: 'Time Tracking',
	dailyNotePath: '',
	sickLeaveUnfiledPrefix: 'SL',
	sickLeaveFiledPrefix: 'SLF',
	vacationLeaveUnfiledPrefix: 'V',
	vacationLeaveFiledPrefix: 'VF',
	ignoreLinePrefix: 'OOO',
	debugMode: false
};

export class TimeTrackingSettingTab extends PluginSettingTab {
	plugin: TimeTrackingPlugin;

	constructor(app: App, plugin: TimeTrackingPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;

		containerEl.empty();

		new Setting(containerEl)
			.setName('Time Tracking Section Name')
			.setDesc("The name of the section in the daily note that contains time tracking entries.")
			.addText((text) =>
				text
					.setPlaceholder('Time Tracking')
					.setValue(this.plugin.settings.timeTrackingSectionName)
					.onChange(async (value) => {
						this.plugin.settings.timeTrackingSectionName = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Sick Leave Unfiled String Prefix')
			.setDesc("The string prefix for each note line that indicates sick leave not yet reported outside of Obsidian.")
			.addText((text) =>
				text.setPlaceholder('SL')
					.setValue(this.plugin.settings.sickLeaveUnfiledPrefix)
					.onChange(async (value) => {
						this.plugin.settings.sickLeaveUnfiledPrefix = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Sick Leave Filed String Prefix')
			.setDesc("The string prefix for each note line that indicates sick leave reported outside of Obsidian.")
			.addText((text) =>
				text.setPlaceholder('SLF')
					.setValue(this.plugin.settings.sickLeaveFiledPrefix)
					.onChange(async (value) => {
						this.plugin.settings.sickLeaveFiledPrefix = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Vacation Unfiled String Prefix')
			.setDesc("The string prefix for each note line that indicates vacation not yet reported outside of Obsidian.")
			.addText((text) =>
				text.setPlaceholder('V')
					.setValue(this.plugin.settings.vacationLeaveUnfiledPrefix)
					.onChange(async (value) => {
						this.plugin.settings.vacationLeaveUnfiledPrefix = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Vacation Filed String Prefix')
			.setDesc("The string prefix for each note line that indicates vacation reported outside of Obsidian.")
			.addText((text) =>
				text.setPlaceholder('VF')
					.setValue(this.plugin.settings.vacationLeaveFiledPrefix)
					.onChange(async (value) => {
						this.plugin.settings.vacationLeaveFiledPrefix = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Ignore Time Entry Prefix')
			.setDesc("The string prefix for each note line where you wish to ignore the time entry.")
			.addText((text) =>
				text.setPlaceholder('OOO')
					.setValue(this.plugin.settings.ignoreLinePrefix)
					.onChange(async (value) => {
						this.plugin.settings.ignoreLinePrefix = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName('Debug Mode')
			.setDesc("Enable debug mode for the plugin so that it outputs to the Obsidian Developer Console.")
			.addToggle((cb) => cb.setValue(this.plugin.settings.debugMode)
		                         .onChange(async (value) => {
									this.plugin.settings.debugMode = value;
									await this.plugin.saveSettings();
								 })
						);
	}
}
