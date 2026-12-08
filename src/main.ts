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

import Chart from 'chart.js/auto';

import ChartDataLabels from 'chartjs-plugin-datalabels';

import {
	TimeEntry,
	FileProcessingResult,
	FileProcessor
} from './FileProcessor';

import {
    hours
} from './common';

import {
	DEFAULT_SETTINGS,
	TimeTrackingPluginSettings,
	TimeTrackingSettingTab,
} from './settings';

import * as Const from './constants';

// A single time entry in a given file.
export interface DailyNotePath {
	path: string
	fileName: string
}

export default class TimeTrackingPlugin extends Plugin {
	settings!: TimeTrackingPluginSettings;

	async debug(...args) {
		if(this.settings.debugMode) {
			console.debug(...args);
		}
	}

	async getDailyNoteFormat() {
		// We use the daily notes plugin to determine the date format.
		// Fetch a core plugin instance (returns null if disabled)
		const dailyNotes = this.app.internalPlugins.getEnabledPluginById("daily-notes");
		let format: DailyNotePath = {
			path: '',
			fileName: 'YYYY-MM-DD'
		};

		let configFormat: string = '';

		if (dailyNotes) {
			configFormat = dailyNotes.getFormat();
		}

		if(configFormat.lastIndexOf('/') > 0) {
			this.debug('Config format:', configFormat);

			format.path = configFormat.substring(0, configFormat.lastIndexOf('/'));
			format.fileName = configFormat.substring(configFormat.lastIndexOf('/') + 1);

			this.debug('Split format:', format);
		}

		if(this.settings.debugMode) {
			console.debug("Daily note format:", format);
		}

		return format;
	}

	async getAllTimeTrackedFiles() {
		const fileSet = this.app.vault.getMarkdownFiles();
		const filesWithSection = fileSet.filter(file => {
			// Fetch the cache for the individual file
			const fileCache = this.app.metadataCache.getFileCache(file);

			// If the file has headings, check if any match your target heading
			if (fileCache && fileCache.headings) {
				return fileCache.headings.some(heading => heading.heading === this.settings.timeTrackingSectionName);
			}

			return false;
		});

		return filesWithSection;
	}

	async OutputTagTable(el: HtmlElement, timeEntries: Array<FileProcessingResult>) {

	}

	async OutputTotalsTable(el: HTMLElement, dateArray, timeEntries: Array<FileProcessingResult>) {
		const format: DailyNotePath = await this.getDailyNoteFormat();

		let totalWorkedMinutes: number = 0.00,
		    totalLeaveMinutes: number = 0.00,
			totalFiledLeave: number = 0.00,
			totalUnfiledLeave: number = 0.00,
			totalMinutes: number = 0.00,
			grandTotalExpectedCurrentWorkDays = 0;

		// Just get the total number of expected hours per week
		// (1 week = 40 hours, 1 day = 8 hours)
		dateArray.forEach(d => {
			// Skip weekends.
			if((d.day() == 0 || d.day() == 6)) {
				return;
			}

			// This intentionally ignores any path settings because we want to
			// catch all notes that might match.
			let date: string = d.format(format.fileName);
			let file = timeEntries.find(f => f.filePath.startsWith(date));

			grandTotalExpectedCurrentWorkDays++;

			if(file) {
				totalMinutes += file.duration.total;
				totalLeaveMinutes += file.duration.leave;
				totalWorkedMinutes += file.duration.noLeave;
				totalFiledLeave += file.duration.filedLeave;
				totalUnfiledLeave = file.duration.unfiledLeave;
			}
		});

		// Assume eight hours per day.
		let grandTotalCurrentWorkHours = grandTotalExpectedCurrentWorkDays * 8;

		const table = el.createEl('table', { cls: 'obstt-listing-table' });

		const totalWorkHourRow = table.createEl('tr');
		let leftWorkHourCell: HTMLTableCellElement = totalWorkHourRow.createEl('td');
		leftWorkHourCell.innerHTML = '<strong>Total Worked Hours</strong>:';
		leftWorkHourCell.setAttribute('colspan', 2);

		totalWorkHourRow.createEl('td').innerHTML = `<code>${this.toHourMinuteString(totalWorkedMinutes)}</code>`;

		const totalLeaveRow = table.createEl('tr');
		let leftTotalLeaveCell = totalLeaveRow.createEl('td');
		leftTotalLeaveCell.innerHTML = '<strong>Leave Hours</strong>:';
		leftTotalLeaveCell.setAttribute('rowspan', 2);

		totalLeaveRow.createEl('td').innerHTML = '<strong>Total</strong>:';
		totalLeaveRow.createEl('td').innerHTML = `<code>${this.toHourMinuteString(totalLeaveMinutes)}</code>`;

		const secondTotalLeaveRow = table.createEl('tr');
		secondTotalLeaveRow.createEl('td').innerHTML = '<strong>Unfiled</strong>:';
		secondTotalLeaveRow.createEl('td').innerHTML = `<code>${this.toHourMinuteString(totalUnfiledLeave)}</code>`;

		const totalRow = table.createEl('tr');
		let totalRowLeftCell = totalRow.createEl('td');
		totalRowLeftCell.innerHTML = '<strong>Total Hours</strong>:';
		totalRowLeftCell.setAttribute('colspan', 2);

		totalRow.createEl('td').innerHTML = `<code>${this.toHourMinuteString(totalMinutes)}</code>`;

		let rowString = `<code>${grandTotalCurrentWorkHours}h</code>`;

		// If there is a gap, report how many hours/minutes remain to close the gap.
		if((grandTotalCurrentWorkHours * 60) > totalMinutes) {
			let diffMinutes = (grandTotalCurrentWorkHours * 60) - totalMinutes;
			rowString += ` (remaining: <code>${this.toHourMinuteString(diffMinutes)}</code>)`;
		}

		const grandTotalExpectedRow = table.createEl('tr');
		let leftGrandTotalRowCell = grandTotalExpectedRow.createEl('td');
		leftGrandTotalRowCell.innerHTML = '<strong>Total Expected Work Hours</strong:';
		leftGrandTotalRowCell.setAttribute('colspan', 2);

		grandTotalExpectedRow.createEl('td').innerHTML = rowString;
	}

	toHourMinuteString(numMinutes: number) {
		let momentObj = moment.duration(numMinutes, 'minutes');
		return `${Math.floor(momentObj.asHours())}h ${momentObj.minutes()}m`;
	};

	async OutputSummaryTable(el: HTMLElement, dateArray, timeEntries: Array<FileProcessingResult>) {
		const format: DailyNotePath = await this.getDailyNoteFormat();

		const table = el.createEl('table', { cls: 'obstt-listing-table' });
		const header = table.createEl('tr');

		header.createEl('th').innerHTML = 'Date';
		header.createEl('th').innerHTML = 'Work<br/>Hours<br/>(Day)';
		header.createEl('th').innerHTML = 'Leave<br/>Hours<br/>(Day)';
		header.createEl('th').innerHTML = 'Total<br/>Hours<br/>(Day)';
		header.createEl('th').innerHTML = 'Total<br/>Hours<br/>(Week)';

		let weekNum = 0,
			weekTotalHours = 0;

		// Loop every date from min to maxdate to output. Skip weekends.
		dateArray.forEach(d => {
			// This intentionally ignores any path settings because we want to
			// catch all notes that might match.
			let date: string = d.format(format.fileName);
			let file = timeEntries.find(f => f.filePath.startsWith(date));

			// Skip weekends except when a file exists; if a file exists,
			// assume it should be processed.
			if((d.day() == 0 || d.day() == 6) && file === undefined) {
				return;
			}

			if(d.isoWeek() !== weekNum) {
				let headerRow = table.createEl('tr');
				let weekDate = d.clone();

				const monWeek = weekDate.weekday(1).format('MM/DD');
				const friWeek = weekDate.weekday(5).format('MM/DD');

				const week = weekDate.format('[Week] WW [(' + monWeek + ' - ' + friWeek + ')]');

				headerRow.createEl('th', { text: week }).setAttribute('colspan', 5);
				weekNum = d.isoWeek();
				weekTotalHours = 0;
			}

			let row = table.createEl('tr');
			row.createEl('td', { text: d.format(format.fileName) });

			if(file) {
				weekTotalHours += file.duration.total;

				row.createEl('td').innerHTML = `<code>${hours(file.duration.noLeave)}</code>`;

				let leaveHourCell = row.createEl('td');
				leaveHourCell.innerHTML = `<code>${hours(file.duration.leave)}</code>`;

				if(file.duration.unfiledLeave > 0) {
					leaveHourCell.innerHTML += ' ' + Const.UNFILED_LEAVE_EMOJI;
				}
				else if(file.duration.leave > 0 && file.duration.leave == file.duration.filedLeave) {
					leaveHourCell.innerHTML += ' ' + Const.FILED_LEAVE_EMOJI;
				}

				row.createEl('td').innerHTML = `<code>${hours(file.duration.total)}</code>`;
				row.createEl('td').innerHTML = `<code>${hours(weekTotalHours)}</code>`;
			}
			else {
				row.createEl('td', { text: 'No time entry data found for this date.' }).setAttribute('colspan', 4);
			}
		});
	}

	async onload() {
		await this.loadSettings();

		// This creates an icon in the left ribbon.
		this.addRibbonIcon('watch', 'Daily Note Timetracking', (_evt: MouseEvent) => {
			// Called when the user clicks the icon.
			new Notice('This is a notice!');
		});

		this.registerMarkdownCodeBlockProcessor('timetrackalltags', async (source, el, ctx) => {
			const fileProcessor: FileProcessor = new FileProcessor(this.settings, this.app);
			const filesWithSection = await this.getAllTimeTrackedFiles();
			const todayYear = moment().year();
			const format: DailyNotePath = await this.getDailyNoteFormat();
			const today = moment();

			this.debug("filesWithSection", filesWithSection);
			this.debug("todayYear", todayYear);
			this.debug("daily note format setting is", format);

			if(this.settings.debugMode) {
				console.groupCollapsed('checking for files for current week');
			}

			const filesForWeek = filesWithSection.sort().filter(f => {
				// Attempt to parse the file name based on the daily note setting.
				let fileDate = moment(f.basename, format.fileName);

				return (fileDate.year() == todayYear && fileDate <= today);
			});

			if(this.settings.debugMode) {
				console.groupEnd();
			}

			this.debug("filesForWeek", filesForWeek);

			if(!filesForWeek || filesForWeek.length == 0) {
				el.createDiv({ text: 'No files found for current year.' });
				return;
			}

			let results: Array<FileProcessingResult> = [];

			for(let i = 0; i < filesForWeek.length; i++) {
				const file = filesForWeek[i];
				const fileData = this.app.vault.getFileByPath(file.path);
				const result: FileProcessingResult = await fileProcessor.processNoteFile(fileData);

				results.push(result);
			}

			let tagTotals = {};
			let totalDuration = 0;
			let totalLeaveDuration = 0;

			results.forEach(r => {
				totalDuration += r.duration.total;
				totalLeaveDuration += r.duration.leave;

				Object.keys(r.tagEntries).forEach(t => {
					if(!Object.hasOwn(tagTotals, t)) {
						tagTotals[t] = 0;
					}

					tagTotals[t] += r.tagEntries[t];
				});
			});

			el.createEl('div').innerHTML = `<strong>${todayYear} - All Tag Activity</strong>`;

			// Create a wrapper div for the table data and the canvas.
			let wrapper = el.createEl('div');
			wrapper.addClass('obstt-week-summary');

			let table = wrapper.createEl('table');
			let totalTaggedDuration: number = 0;
			let totalPct: number = 0;

			let headerRow = table.createEl('tr');

			headerRow.createEl('th', { text: 'Tag' });
			headerRow.createEl('th', { text: 'Hours' });
			headerRow.createEl('th', { text: '% Time' });

			let tagPercentages = {};

			Object.keys(tagTotals).forEach(t => {
				let row = table.createEl('tr');
				let pct = Math.round((tagTotals[t] / totalDuration) * 100);

				row.createEl('td', {text: t });
				row.createEl('td').innerHTML = `<code>${hours(tagTotals[t])}</code>`;
				row.createEl('td').innerHTML = `<code>${pct}%</code>`;

				totalTaggedDuration += tagTotals[t];
				totalPct += pct;

				tagPercentages[t] = hours(tagTotals[t]);
			});

			const totalUntaggedDuration = totalDuration - totalTaggedDuration - totalLeaveDuration;
			const untaggedPct = Math.round((totalUntaggedDuration / totalDuration) * 100);

			tagPercentages['Untagged'] = hours(totalUntaggedDuration);

			let untaggedRow = table.createEl('tr');

			totalDuration += totalUntaggedDuration;
			totalPct += untaggedPct;

			untaggedRow.createEl('td', {text: 'Untagged' });
			untaggedRow.createEl('td').innerHTML = `<code>${hours(totalUntaggedDuration)}</code>`;
			untaggedRow.createEl('td').innerHTML = `<code>${untaggedPct}%</code>`;

			// Leave needs to get called out here otherwise the percentages and total hour sums
			// don't make sense.
			if(totalLeaveDuration > 0) {
				let leavePct = Math.round((totalLeaveDuration / totalDuration) * 100);
				let leaveHours = hours(totalLeaveDuration);
				let leaveRow = table.createEl('tr');

				leaveRow.createEl('td', {text: 'Leave' });
				leaveRow.createEl('td').innerHTML = `<code>${leaveHours}</code>`;
				leaveRow.createEl('td').innerHTML = `<code>${leavePct}%</code>`;

				totalDuration += totalLeaveDuration;
				totalPct += leavePct;

				tagPercentages[`Leave`] = leaveHours;
			}

			let totalRow = table.createEl('tr');

			totalRow.createEl('td');
			totalRow.createEl('td').innerHTML = `<code>${hours(totalDuration)}</code>`;
			totalRow.createEl('td').innerHTML = `<code>${totalPct}%</code>`;

			// Create the canvas.
			const canvasWrapper = wrapper.createEl('div');
			canvasWrapper.addClass('obstt-week-summary-canvas');

			const canvas = canvasWrapper.createEl('canvas');

			this.debug(tagPercentages);

			// Now instantiate chart.js.
			const chart = new Chart(canvas, {
				type: 'pie',
				plugins: [ ChartDataLabels ],
				data: {
					labels: Object.keys(tagPercentages),
					datasets: [{
						data: Object.values(tagPercentages)
					}],
				},
				 options: {
					layout: {
						autoPadding: true,
						padding: 40
					},
					plugins: {
						datalabels: {
							align: 'end',
							anchor: 'end',
							display: 'auto',
							offset: 6,
							clamp: true,
							formatter: (value, context) => {
								const label = context.chart.data.labels[context.dataIndex];
  								return `${label}\n${value}h`;
							}
						},
						legend: {
							display: false,
							position: 'bottom',
							align: 'end'
						}
					}
				}
			});
		});

		this.registerMarkdownCodeBlockProcessor('timetrackweek', async (source, el, ctx) => {
			const fileProcessor: FileProcessor = new FileProcessor(this.settings, this.app);
			const filesWithSection = await this.getAllTimeTrackedFiles();
			const todayWeek = moment().isoWeek();
			const todayYear = moment().year();
			const format: DailyNotePath = await this.getDailyNoteFormat();

			if(this.settings.debugMode) {
				this.debug("filesWithSection", filesWithSection);
				this.debug("todayWeek", todayWeek, "todayYear", todayYear);
				this.debug("daily note format setting is", format);
			}

			if(this.settings.debugMode) {
				console.groupCollapsed('checking for files for current week');
			}

			const filesForWeek = filesWithSection.sort().filter(f => {
				// Attempt to parse the file name based on the daily note setting.
				let fileDate = moment(f.basename, format.fileName);
				this.debug(`checking ${f.basename}: ${fileDate.isoWeek()} against ${todayWeek}`);

				return (fileDate.isoWeek() === todayWeek && fileDate.year() == todayYear);
			});

			if(this.settings.debugMode) {
				console.groupEnd();
			}


			this.debug("filesForWeek", filesForWeek);

			if(!filesForWeek || filesForWeek.length == 0) {
				el.createDiv({ text: 'No files found for current week.' });
				return;
			}

			let results: Array<FileProcessingResult> = [];

			for(let i = 0; i < filesForWeek.length; i++) {
				const file = filesForWeek[i];
				const fileData = this.app.vault.getFileByPath(file.path);
				const result: FileProcessingResult = await fileProcessor.processNoteFile(fileData);

				results.push(result);
			}

			let tagTotals = {};
			let totalDuration = 0;
			let totalLeaveDuration = 0;

			results.forEach(r => {
				totalDuration += r.duration.total;
				totalLeaveDuration += r.duration.leave;

				Object.keys(r.tagEntries).forEach(t => {
					if(!Object.hasOwn(tagTotals, t)) {
						tagTotals[t] = 0;
					}

					tagTotals[t] += r.tagEntries[t];
				});
			});

			el.createEl('div').innerHTML = `<strong>Week ${todayWeek}</strong>`;

			// Create a wrapper div for the table data and the canvas.
			let wrapper = el.createEl('div');
			wrapper.addClass('obstt-week-summary');

			let table = wrapper.createEl('table');
			let totalTaggedDuration: number = 0;
			let totalPct: number = 0;

			let headerRow = table.createEl('tr');

			headerRow.createEl('th', { text: 'Tag' });
			headerRow.createEl('th', { text: 'Hours' });
			headerRow.createEl('th', { text: 'Percent Time' });

			let tagPercentages = {};

			Object.keys(tagTotals).forEach(t => {
				let row = table.createEl('tr');
				let pct = Math.round((tagTotals[t] / totalDuration) * 100);

				row.createEl('td', {text: t });
				row.createEl('td').innerHTML = `<code>${hours(tagTotals[t])}</code>`;
				row.createEl('td').innerHTML = `<code>${pct}%</code>`;

				totalTaggedDuration += tagTotals[t];
				totalPct += pct;

				tagPercentages[t] = hours(tagTotals[t]);
			});

			const totalUntaggedDuration = totalDuration - totalTaggedDuration - totalLeaveDuration;
			const untaggedPct = Math.round((totalUntaggedDuration / totalDuration) * 100);

			tagPercentages['Untagged'] = hours(totalUntaggedDuration);

			let untaggedRow = table.createEl('tr');

			totalDuration += totalUntaggedDuration;
			totalPct += untaggedPct;

			untaggedRow.createEl('td', {text: 'Untagged' });
			untaggedRow.createEl('td').innerHTML = `<code>${hours(totalUntaggedDuration)}</code>`;
			untaggedRow.createEl('td').innerHTML = `<code>${untaggedPct}%</code>`;

			// Leave needs to get called out here otherwise the percentages and total hour sums
			// don't make sense.
			if(totalLeaveDuration > 0) {
				let leavePct = Math.round((totalLeaveDuration / totalDuration) * 100);
				let leaveHours = hours(totalLeaveDuration);
				let leaveRow = table.createEl('tr');

				leaveRow.createEl('td', {text: 'Leave' });
				leaveRow.createEl('td').innerHTML = `<code>${leaveHours}</code>`;
				leaveRow.createEl('td').innerHTML = `<code>${leavePct}%</code>`;

				totalDuration += totalLeaveDuration;
				totalPct += leavePct;

				tagPercentages[`Leave`] = leaveHours;
			}

			let totalRow = table.createEl('tr');

			totalRow.createEl('td');
			totalRow.createEl('td').innerHTML = `<code>${hours(totalDuration)}</code>`;
			totalRow.createEl('td').innerHTML = `<code>${totalPct}%</code>`;

			// Create the canvas.
			const canvasWrapper = wrapper.createEl('div');
			canvasWrapper.addClass('obstt-week-summary-canvas');

			const canvas = canvasWrapper.createEl('canvas');

			this.debug(tagPercentages);

			// Now instantiate chart.js.
			const chart = new Chart(canvas, {
				type: 'pie',
				plugins: [ ChartDataLabels ],
				data: {
					labels: Object.keys(tagPercentages),
					datasets: [{
						data: Object.values(tagPercentages)
					}],
				},
				 options: {
					layout: {
						autoPadding: true,
						padding: 40
					},
					plugins: {
						datalabels: {
							align: 'end',
							anchor: 'end',
							display: 'auto',
							offset: 6,
							clamp: true,
							formatter: (value, context) => {
								const label = context.chart.data.labels[context.dataIndex];
  								return `${label}\n${value}h`;
							}
						},
						legend: {
							display: false,
							position: 'bottom',
							align: 'end'
						}
					}
				}
			});
		});

		this.registerMarkdownCodeBlockProcessor('timetracksummary', async (source, el, ctx) => {
			const fileProcessor: FileProcessor = new FileProcessor(this.settings, this.app);
			const filesWithSection = await this.getAllTimeTrackedFiles();
			const format: DailyNotePath = await this.getDailyNoteFormat();

			let results: Array<FileProcessingResult> = [];
			let minDate = moment();
			let maxDate = moment();

			for(let i = 0; i < filesWithSection.length; i++) {
				const file = filesWithSection[i];
				const fileData = this.app.vault.getFileByPath(file.path);
				const result: FileProcessingResult = await fileProcessor.processNoteFile(fileData);

				// Attempt to parse the file name based on the daily note setting.
				let fileDate = moment(file?.basename, format.fileName);

				if(fileDate < minDate) {
					minDate = fileDate;
				}
				else if(fileDate > maxDate) {
					maxDate = fileDate;
				}

				results.push(result);
			}

			let loopMax = moment(); // Always only go up to current date for
									// the first table listing. Future weeks
									// list later.

			if(maxDate < loopMax) {
				loopMax = maxDate.clone();
			}

			let currentDates = [];
			let futureDates = [];

			for(let d = minDate; d <= maxDate; d.add(1, 'd')) {
				if(d < loopMax) {
					currentDates.push(d.clone());
				}
				else {
					// For future dates, we don't necessarily want to see all
					// the gaps, since this section is only there to give an idea
					// of what upcoming entries (e.g., leave) exist.
					let file = results.find(f => f.filePath.startsWith(d.format(format.fileName)));

					if(file) {
						futureDates.push(d.clone());
					}
				}
			}

			// Output current data.
			el.createEl('p').innerHTML = `<strong>Year to Date</strong>`;
			await this.OutputTotalsTable(el, currentDates, results)
			await this.OutputSummaryTable(el, currentDates, results);

			// If there's any future information, output that.
			if(futureDates.length > 0) {
				el.createEl('p').innerHTML = `<strong>Future Entries</strong>`;
				await this.OutputSummaryTable(el, futureDates, results);
			}
		});

		this.registerMarkdownCodeBlockProcessor('timetrack', async (source, el, ctx) => {
			const fileProcessor: FileProcessor = new FileProcessor(this.settings, this.app);
			const file = this.app.vault.getFileByPath(ctx.sourcePath);
			const result: FileProcessingResult = await fileProcessor.processNoteFile(file);

			if(result.timeEntries.length ==  0) {
				const div = el.createEl('div');
				div.innerText = 'No time entries found.';

				return;
			}

			const para = el.createEl('p');
			para.innerHTML +=
				`<strong>Hours Worked Today:</strong> <code>${hours(result.duration.noLeave)}</code> ` +
				`<strong>Leave Hours:</strong> <code>${hours(result.duration.leave)}</code> ` +
				`<strong>Total:</strong> <code>${hours(result.duration.total)}</code>`;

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
				row.createEl('td').innerHTML = `<code>${hours(entry.duration)}</code>`;
				row.createEl('td').innerHTML = `<code>${hours(cumulativeNoLeave)}</code>`;
				row.createEl('td').innerHTML = `<code>${hours(cumulative)}</code>`;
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
					let pct = Math.round((result.tagEntries[tag] / result.duration.total) * 100);

					totalTaggedDuration += result.tagEntries[tag];
					totalDuration += result.tagEntries[tag];
					totalPct += pct;

					row.createEl('td', {text: tag });
					row.createEl('td').innerHTML = `<code>${hours(result.tagEntries[tag])}</code>`;
					row.createEl('td').innerHTML = `<code>${pct}%</code>`;
				})

				const totalUntaggedDuration = result.duration.total - result.duration.leave - totalTaggedDuration;

				const untaggedPct = Math.round((totalUntaggedDuration / result.duration.total) * 100);

				let untaggedRow = tagTable.createEl('tr');

				totalDuration += totalUntaggedDuration;
				totalPct += untaggedPct;

				untaggedRow.createEl('td', {text: 'Untagged' });
				untaggedRow.createEl('td').innerHTML = `<code>${hours(totalUntaggedDuration)}</code>`;
				untaggedRow.createEl('td').innerHTML = `<code>${untaggedPct}%</code>`;

				// Leave needs to get called out here otherwise the percentages and total hour sums
				// don't make sense.
				if(result.duration.leave > 0) {
					let leavePct = Math.round((result.duration.leave / result.duration.total) * 100);
					let leaveRow = tagTable.createEl('tr');

					leaveRow.createEl('td', {text: 'Leave' });
					leaveRow.createEl('td').innerHTML = `<code>${hours(result.duration.leave)}</code>`;
					leaveRow.createEl('td').innerHTML = `<code>${leavePct}%</code>`;

					totalDuration += result.duration.leave;
					totalPct += leavePct;
				}

				let totalRow = tagTable.createEl('tr');

				totalRow.createEl('td');
				totalRow.createEl('td').innerHTML = `<code>${hours(totalDuration)}</code>`;
				totalRow.createEl('td').innerHTML = `<code>${totalPct}%</code>`;
			}
		});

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
}
