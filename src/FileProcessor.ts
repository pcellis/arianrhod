import {
	App,
	Notice,
	Plugin,
	stringifyYaml,
	TAbstractFile,
	TFile,
    View
} from 'obsidian';

import {
	TimeTrackingPluginSettings
} from './settings';

export type LeaveType = 'none' | 'sick' | 'vacation';

// A single time entry in a given file.
export interface TimeEntry {
	date: Date
	timeStart: string
	timeEnd: string
	tags: Array<string>,
	leaveType: LeaveType,
	isFiledLeave: boolean
	duration: number
}

// Result of processing a file.
export interface FileProcessingResult {
    filePath: string
	duration: {
		// Total number of minutes in the file
		total: number,
		// Total number of leave minutes in the file, regardless of filed or unfiled
		leave: number,
		// Total number of non-leave minutes in the file
		noLeave: number,
		// Total number of leave minutes marked as filed in the file
		filedLeave: number,
		// Total number of leave minutes marked as unfiled in the file
		unfiledLeave: number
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

export class FileProcessor {
    settings: TimeTrackingPluginSettings;
    app: App;

    constructor(settings: TimeTrackingPluginSettings, app: App) {
        this.settings = settings;
        this.app = app;
    }

	async processFileContents(
		content: string,
		fileName: string
	): Promise<FileProcessingResult> {
		const timeRegex: RegExp = /([01]?\d|2[0-3]):[0-5]\d/;
		const timeFormat: string = 'HH:mm';
		const now = moment(); // Get today's data so we can compare against the page.

		const emptyResult: FileProcessingResult = {
			filePath: fileName,
			duration: {
				total: 0,
				leave: 0,
				noLeave: 0
			},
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

		let ignoreLinePrefixes: Array<string> =
			getPrefixes(this.settings.ignoreLinePrefix);

		// Get the date of the file.
		let fileNameNoExtension: string = fileName.replace('.md', '');
		let fileNameAsDate = moment(fileNameNoExtension, 'YYYY-MM-DD');

		timeLines.forEach(line => {
			if(ignoreLinePrefixes.filter(s => line.startsWith(s)).length > 0) {
				return; // Ignore the line, as requested.
			}

			const startOffset: number = line.search(timeRegex);
			let firstSpace = line.indexOf(' ', startOffset);

			let firstTime: string = '';

			if(firstSpace > -1) {
				firstTime = line.substring(startOffset, firstSpace)
				.padStart(5, '0');
			} else {
				// No space found, just seek to end of string.
				firstTime = line.substring(startOffset);
			}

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

			let leaveType: LeaveType = 'none';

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
				noLeave: timeEntries.filter(e => e.leaveType == 'none').reduce((x, e) => x + e.duration, 0),
				filedLeave: timeEntries.filter(e => e.leaveType != 'none' && e.isFiledLeave == true).reduce((x, e) => x + e.duration, 0),
				unfiledLeave: timeEntries.filter(e => e.leaveType != 'none' && e.isFiledLeave == false).reduce((x, e) => x + e.duration, 0)
			}
		};
	}

	async processNoteFile(
		_file: TAbstractFile
	): Promise<FileProcessingResult> {
		const emptyResult: FileProcessingResult = {
			filePath: '',
			duration: {
				total: 0,
				leave: 0,
				noLeave: 0
			},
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
			duration: {
				total: 0,
				leave: 0,
				noLeave: 0
			},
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