import {
	App,
	moment,
	Notice,
	Plugin,
	stringifyYaml,
	TAbstractFile,
	TFile,
    View
} from 'obsidian';

import {
	DEFAULT_SETTINGS,
	TimeTrackingPluginSettings,
	TimeTrackingSettingTab,
} from './settings';

import * as Const from './constants';

// A single time entry in a given file.
interface TimeEntry {
	date: Date
	timeStart: string
	timeEnd: string
	tags: Array<string>,
	leaveType: 'none' | 'sick' | 'vacation'
	isFiledLeave: boolean
	duration: number
}

// Result of processing a file.
interface FileProcessingResult {
    filePath: string
	duration: {
		total: number,
		leave: number,
		noLeave: number
	}
	timeEntries: Array<TimeEntry>
	tagEntries: Array<string>
    errors: Array<{
        message: string
    }>
    /**
     * Whether the file content was actually modified and saved.
     */
    updated?: boolean
}

export default class TimeTrackingPlugin extends Plugin {
	settings!: TimeTrackingPluginSettings;

	async onload() {
		await this.loadSettings();

		// This creates an icon in the left ribbon.
		this.addRibbonIcon('watch', 'Daily Note Timetracking', (_evt: MouseEvent) => {
			// Called when the user clicks the icon.
			new Notice('This is a notice!');
		});

		this.registerMarkdownCodeBlockProcessor('timetrack', async (source, el, ctx) => {
			const file = this.app.vault.getFileByPath(ctx.sourcePath);
			const result: FileProcessingResult = await this.processNoteFile(file);

			if(result.timeEntries.length ==  0) {
				const div = el.createEl('div');
				div.innerText = 'No time entries found.';

				return;
			}

			console.log(result);

			const para = el.createEl('p');
			para.innerHTML +=
				`<strong>Hours Worked Today:</strong> <code>${this.hours(result.duration.noLeave)}</code> ` +
				`<strong>Leave Hours:</strong> <code>${this.hours(result.duration.leave)}</code> ` +
				`<strong>Total:</strong> <code>${this.hours(result.duration.total)}</code>`;



			const table = el.createEl('table', { cls: 'obstt-listing-table' });
			const headerRow = table.createEl('tr');

			headerRow.createEl('th').innerHTML = 'Start<br/>Time';
			headerRow.createEl('th').innerHTML = 'End<br/>Time';
			headerRow.createEl('th', { text: 'Leave?' });
			headerRow.createEl('th').innerHTML = 'Hours<br/>In Entry';
			headerRow.createEl('th').innerHTML = 'Total<br/>(No Leave)';
			headerRow.createEl('th', { text: 'Total' });
			headerRow.createEl('th', { text: 'Tags', cls: 'obstt-tags-cell' });

			let cumulative = 0.00,
			    cumulativeNoLeave = 0.00,
				cumulativeLeave = 0.00;

			result.timeEntries.forEach(entry => {
				const row = table.createEl('tr');

				let leaveText = '';

				if(entry.leaveType != 'none') {
					leaveText = 'Yes ';
					leaveText += (entry.isFiledLeave
									? Const.FILED_LEAVE_EMOJI
									: Const.UNFILED_LEAVE_EMOJI);
				}

				cumulative += entry.duration;

				if(entry.leaveType != 'none') {
					cumulativeLeave += entry.duration;
				} else {
					cumulativeNoLeave += entry.duration;
				}

				row.createEl('td', { text: entry.timeStart });
				row.createEl('td', { text: entry.timeEnd });
				row.createEl('td', { text: leaveText, cls: 'obstt-nowrap-cell' });
				row.createEl('td').innerHTML = `<code>${this.hours(entry.duration)}</code>`;
				row.createEl('td').innerHTML = `<code>${this.hours(cumulativeNoLeave)}</code>`;
				row.createEl('td').innerHTML = `<code>${this.hours(cumulative)}</code>`;
				row.createEl('td', { text: (entry.tags.length > 0 ? entry.tags.join(', ') : '') });
			});

			let tagKeys = Object.keys(result.tagEntries);

			if(tagKeys.length > 0) {
				// Output tag data.
				let tagTable = el.createEl('table');
				let totalTaggedDuration: number = 0;

				let headerRow = tagTable.createEl('tr');

				headerRow.createEl('th', { text: 'Tag' });
				headerRow.createEl('th', { text: 'Hours' });
				headerRow.createEl('th', { text: 'Percent Time' });

				let totalDuration = 0,
				    totalPct = 0;

				tagKeys.forEach(tag => {
					let row = tagTable.createEl('tr');
					let pct = Math.round((result.tagEntries[tag] / result.duration.total) * 100, 2);

					totalTaggedDuration += result.tagEntries[tag];
					totalDuration += result.tagEntries[tag];
					totalPct += pct;

					row.createEl('td', {text: tag });
					row.createEl('td').innerHTML = `<code>${this.hours(result.tagEntries[tag])}</code>`;
					row.createEl('td').innerHTML = `<code>${pct}%</code>`;
				})

				const totalUntaggedDuration = result.duration.total - totalTaggedDuration;
				const untaggedPct = Math.round((totalUntaggedDuration / result.duration.total) * 100, 2);

				let untaggedRow = tagTable.createEl('tr');

				totalDuration += totalUntaggedDuration;
				totalPct += untaggedPct;

				untaggedRow.createEl('td', {text: 'Untagged' });
				untaggedRow.createEl('td').innerHTML = `<code>${this.hours(totalUntaggedDuration)}</code>`;
				untaggedRow.createEl('td').innerHTML = `<code>${untaggedPct}%</code>`;

				let totalRow = tagTable.createEl('tr');

				totalRow.createEl('td');
				totalRow.createEl('td').innerHTML = `<code>${this.hours(totalDuration)}</code>`;
				totalRow.createEl('td').innerHTML = `<code>${totalPct}%</code>`;
			}
		});

		this.addCommand({
			id: 'timetrack-aggregate',
			name: 'Scan and aggregate all time tracking entries',
			callback: async () => {
				const allVaultFiles = this.app.vault.getMarkdownFiles()

				const progressNotice = new Notice(
					'Timetracker: Aggregating all time entries...',
					0
				)

				try {
					for(let i = 0; i < allVaultFiles.length; i++) {
						this.processNoteFile(allVaultFiles[i])
					}
				}
				finally {
					progressNotice.hide()
				}
			}
		})

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new TimeTrackingSettingTab(this.app, this));
	}

	onunload() {}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<TimeTrackingPluginSettings>,
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	hours = (minutes: number) => (minutes / 60).toFixed(2);

	async processFileContents(
		content: string,
		fileName: string
	): Promise<FileProcessingResult> {
		const timeRegex: RegExp = /([01]?\d|2[0-3]):[0-5]\d/;
		const timeFormat: string = 'HH:mm';
		const now = moment(); // Get today's data so we can compare against the page.

		const emptyResult: FileProcessingResult = {
			filePath: fileName,
			errors: [],
			tagEntries: [],
			timeEntries: []
		}

		if(content.trim().length === 0) {
			return emptyResult;
		}

		const lines = content.split('\n');
		let timeLines: string[] = [];

		let tagAccumulations: string[] = [];

		lines.forEach(line => {
			// Find all lines that have HH:mm or H:mm format lines in them -
			// don't worry about parsing yet, just find them and set them aside.
			if(line.match(timeRegex)) {
				timeLines.push(line);
			}
		})

		if(timeLines.length == 0) {
			return emptyResult;
		}

		let timeEntries: Array<TimeEntry> = [];

		let getPrefixes = (prefix: string) => [
			`- ${prefix} `,
			`${prefix} `
		];

		let sickLeaveUnfiledPrefixes: Array<string> =
			 getPrefixes(this.settings.sickLeaveUnfiledPrefix);
		let sickLeaveFiledPrefixes: Array<string> =
			getPrefixes(this.settings.sickLeaveFiledPrefix);
		let sickLeavePrefixes: Array<string> = [
			...sickLeaveUnfiledPrefixes,
			...sickLeaveFiledPrefixes
		];

		let vacationUnfiledPrefixes: Array<string> =
			getPrefixes(this.settings.vacationLeaveUnfiledPrefix);
		let vacationFiledPrefixes: Array<string> =
			getPrefixes(this.settings.vacationLeaveFiledPrefix);
		let vacationLeavePrefixes: Array<string> = [
			...vacationUnfiledPrefixes,
			...vacationFiledPrefixes
		];

		let filedLeavePrefixes: Array<string> = [
			...sickLeaveFiledPrefixes,
			...vacationFiledPrefixes
		];

		// Get the date of the file.
		let fileNameNoExtension: string = fileName.replace('.md', '');
		let fileNameAsDate = moment(fileNameNoExtension, 'YYYY-MM-DD');

		timeLines.forEach(line => {
			const startOffset: number = line.search(timeRegex);
			const firstTime: string =
				line.substring(startOffset, line.indexOf(' ', startOffset))
					.padStart(5, '0');
			const firstTimeAsMoment: moment = moment(firstTime, timeFormat);

			const restOfLine: string = line.substring(startOffset + firstTime.length);
			const nextOffset: number = restOfLine.search(timeRegex);
			let secondTime: string = '';
			let secondTimeAsMoment: moment;
			let secondTimeAutoCalculated: boolean = false;
			let secondTimeDifferentDate: boolean = false;

			if(nextOffset > -1) {
				secondTime = restOfLine.substring(nextOffset)
								.padStart(5, '0');

				if(secondTime.indexOf(' ') > 0) {
					secondTime = secondTime.substring(0, secondTime.indexOf(' '));
				}
			}

			// Empty times make it impossible to calculate durations, so either
			// autofill with the EOD time or autofill with the current date's
			// time.
			if(secondTime.trim() == '') {
				secondTimeAutoCalculated = true;

				if(!now.isSame(fileNameAsDate, 'date')) {
					// End the time at the end of the day, as we're not on the
					// same date.
					secondTime = '23:59';
					secondTimeDifferentDate = true;
				}
				else {
					secondTime = now.format(timeFormat);
				}
			}

			secondTimeAsMoment = moment(secondTime, timeFormat);

			// Parse for tags.
			let tagLine: string  = line;
			let tags: Array<string> = [];

			while(tagLine.indexOf('#') > -1) {
				const offset: number = tagLine.indexOf('#');
				let theTag: string = tagLine.substring(offset);
				let spaceOffset: number = theTag.indexOf(' ');

				if(spaceOffset > -1) {
					theTag = theTag.substring(0, spaceOffset);
				}

				tags.push(theTag);
				tagLine = tagLine.substring(offset + theTag.length);
			}

			const entryDuration = moment.duration(secondTimeAsMoment.diff(firstTimeAsMoment)).asMinutes();

			tags.forEach(tag => {
				if(!tagAccumulations[tag]) {
					tagAccumulations[tag] = 0;
				}

				let tagDuration = entryDuration / tags.length;

				tagAccumulations[tag] += tagDuration;
			})

			let leaveType: string = 'none';

			if(sickLeavePrefixes.filter(s => line.startsWith(s)).length > 0) {
				leaveType = 'sick';
			}

			if(vacationLeavePrefixes.filter(s => line.startsWith(s)).length > 0) {
				leaveType = 'vacation'
			}

			timeEntries.push({
				date: fileNameAsDate,
				timeStart: firstTime,
				timeEnd: secondTime,
				tags: tags,
				leaveType: leaveType,
				duration: entryDuration,
				isFiledLeave: (filedLeavePrefixes.filter(s => line.startsWith(s)).length > 0)
			})
		});

		// Sort by start time prior to return.
		timeEntries.sort((a, b) => a.timeStart.localeCompare(b.timeStart));

		return {
			filePath: fileName,
			errors: [],
			timeEntries: timeEntries,
			tagEntries: tagAccumulations,
			duration: {
				total: timeEntries.reduce((x, e) => x + e.duration, 0),
				leave: timeEntries.filter(e => e.leaveType != 'none').reduce((x, e) => x + e.duration, 0),
				noLeave: timeEntries.filter(e => e.leaveType == 'none').reduce((x, e) => x + e.duration, 0)
			}
		};
	}

	async processNoteFile(
		_file: TAbstractFile
	): Promise<FileProcessingResult> {
		const emptyResult: FileProcessingResult = {
			filePath: '',
			errors: [],
			timeEntries: [],
			tagEntries: []
		}

		// Abstract file type can be a file or folder, check for an actual file.
		if(!(_file instanceof TFile)) {
			return emptyResult
		}

		const file = _file
		const result: FileProcessingResult = {
			filePath: file.path,
			errors: [],
			tagEntries: [],
			timeEntries: []
		}

		try {
			const fileCache = this.app.metadataCache.getFileCache(file);

			if(!fileCache || !fileCache.sections) {
				return result;
			}

			// Get file metadata so we can find the sections needed.
			const text = await this.app.vault.cachedRead(file);

			// Find the heading by name. This then allows us to query the section
			// data later to find start/end positions to pull the section content
			// using substring operations.
			const targetHeading = fileCache.headings?.find(
				h => h.heading === this.settings.timeTrackingSectionName
			);

			if(!targetHeading) {
				return result;
			}

			// Find the section data.
			const section = fileCache.sections.find(
				s => s.type === "heading"
						&& s.position.start.line === targetHeading.position.start.line
			);

			// Determine where the section ends. Is there another section after
			// the one we just found, or do we need to go to the end of the
			// file?
			const nextSection = fileCache.sections.find(
				s => s.type === "heading"
						&& s.position.start.line > targetHeading.position.start.line
			);

			let sectionText: string = '';

			if(section) {
				const startOffset = section.position.start.offset;
				let endOffset = text.length - startOffset;

				if(nextSection) {
					endOffset = nextSection.position.start.offset;
				}

				sectionText = text.substring(startOffset, endOffset);
			}

			// Now that we have the section text of the section configured in
			// settings as containing time tracking entries, we can start trying
			// to parse out.
			const processResult: FileProcessingResult
				= await this.processFileContents(sectionText, file.name);

			return processResult;
		}
		finally {

		}

		return result;
	}
}
