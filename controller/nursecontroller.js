const mongoose = require('mongoose');
const fs = require('fs');
const csv = require('csvtojson');
const HealthRecord = require('../model/nurseschema');
const bs = require('../utils/bikramSambat');
const Medicine = require('../model/medicineschema');
const MedicineDistribution = require('../model/medicinedistribution');
const PadDistribution = require('../model/padrecordschema');
const { studentrecordschema, classSchema } = require('../model/adminschema');
const { marksheetsetupschemaForAdmin } = require('../model/marksheetschema');
const { staffSchema } = require('../model/staffschema');

const StudentRecord = mongoose.models.studentRecord ||
    mongoose.model('studentRecord', studentrecordschema, 'studentrecord');
const ClassList = mongoose.models.studentClass ||
    mongoose.model('studentClass', classSchema, 'classlist');
const MarksheetSetup = mongoose.models.marksheetSetup ||
    mongoose.model('marksheetSetup', marksheetsetupschemaForAdmin, 'marksheetSetup');
const Staff = mongoose.models.staff ||
    mongoose.model('staff', staffSchema, 'staff');

const calculateAgeFromDob = (dobValue) => {
    const dob = dobValue ? new Date(dobValue) : null;
    if (!dob || Number.isNaN(dob.getTime())) {
        return '';
    }

    const today = new Date();
    let years = today.getFullYear() - dob.getFullYear();
    let months = today.getMonth() - dob.getMonth();
    let days = today.getDate() - dob.getDate();

    if (days < 0) {
        months -= 1;
        const previousMonth = new Date(today.getFullYear(), today.getMonth(), 0);
        days += previousMonth.getDate();
    }

    if (months < 0) {
        years -= 1;
        months += 12;
    }

    return `${years} Year ${months} Month ${days} Days`;
};

const normalizeNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

const normalizeStaffName = (value) => String(value || '').replace(/\s+/g, ' ').trim();

const extractStaffName = (row) => {
    if (!row || typeof row !== 'object') {
        return '';
    }

    const mapped = Object.keys(row).reduce((acc, key) => {
        acc[String(key || '').trim().toLowerCase()] = row[key];
        return acc;
    }, {});

    const candidates = ['staffname', 'staff name', 'name', 'staff'];
    for (const key of candidates) {
        const value = mapped[key];
        const normalized = normalizeStaffName(value);
        if (normalized) {
            return normalized;
        }
    }

    const fallback = normalizeStaffName(Object.values(row)[0]);
    return fallback;
};

const resolveHeightCmFromInputs = (heightFeet, heightInch) => {
    const inchValue = normalizeNumber(heightInch);
    if (inchValue !== null && inchValue > 0) {
        return inchValue;
    }

    const feetValue = normalizeNumber(heightFeet);
    if (feetValue !== null && feetValue > 0) {
        return feetValue;
    }

    return null;
};

const resolveHeightCm = (student) => {
    if (!student || typeof student !== 'object') {
        return null;
    }

    const directHeightCm = normalizeNumber(student.heightCm);
    if (directHeightCm !== null) {
        return directHeightCm;
    }

    const heightText = String(student.height || '').trim().toLowerCase();
    const cmMatch = heightText.match(/(\d+(?:\.\d+)?)\s*(cm|centimeter|centimeters)/);
    if (cmMatch) {
        return normalizeNumber(cmMatch[1]);
    }

    const feetMatch = heightText.match(/(\d+(?:\.\d+)?)\s*(ft|feet|foot)/);
    const inchMatch = heightText.match(/(\d+(?:\.\d+)?)\s*(in|inch|inches)/);
    if (feetMatch || inchMatch) {
        return resolveHeightCmFromInputs(feetMatch ? feetMatch[1] : 0, inchMatch ? inchMatch[1] : 0);
    }

    return null;
};

const getBmiValue = (heightCm, weight) => {
    const heightValueCm = normalizeNumber(heightCm);
    const weightKg = normalizeNumber(weight);
    if (heightValueCm === null || heightValueCm <= 0 || weightKg === null || weightKg <= 0) {
        return '';
    }
    const meters = heightValueCm / 100;
    if (meters <= 0) {
        return '';
    }
    return (weightKg / (meters * meters)).toFixed(2);
};

const updateStudentBmiFromStoredData = async (student) => {
    if (!student || typeof student !== 'object') {
        return null;
    }

    const heightCm = resolveHeightCm(student);
    const weightKg = normalizeNumber(student.weight);
    if (heightCm === null || weightKg === null || weightKg <= 0) {
        return null;
    }

    const nextBmi = getBmiValue(heightCm, weightKg);
    if (!nextBmi) {
        return null;
    }

    const shouldUpdate = String(student.bmi || '') !== nextBmi || Number(student.heightCm) !== Number(heightCm) || String(student.height || '') !== `${heightCm} cm`;
    if (!shouldUpdate) {
        return null;
    }

    student.heightCm = heightCm;
    student.height = `${heightCm} cm`;
    student.bmi = nextBmi;
    await student.save();

    return nextBmi;
};

const backfillStudentBmis = async () => {
    try {
        const students = await StudentRecord.find({
            $or: [
                { weight: { $exists: true, $ne: '' } },
                { heightCm: { $exists: true } },
                { heightFeet: { $exists: true } },
                { heightInch: { $exists: true } },
                { height: { $exists: true, $ne: '' } }
            ]
        }).lean();

        for (const student of students) {
            const doc = await StudentRecord.findById(student._id);
            if (!doc) {
                continue;
            }

            await updateStudentBmiFromStoredData(doc);
        }
    } catch (error) {
        console.error('Error backfilling BMI values:', error);
    }
};

const naturalSort = (left, right) => String(left).localeCompare(String(right), undefined, {
    numeric: true,
    sensitivity: 'base'
});

const nepaliMonthNames = ['Baisakh', 'Jestha', 'Ashadh', 'Shrawan', 'Bhadra', 'Ashwin', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'];

const getNepaliMonthInfo = (record) => {
    const directValue = String(record?.nepaliDate || '').trim();
    const directMatch = directValue.match(/(\d{4})[/-](\d{1,2})/);
    if (directMatch) {
        const monthIndex = Number.parseInt(directMatch[2], 10);
        return {
            year: directMatch[1],
            monthIndex: Number.isFinite(monthIndex) ? monthIndex : null,
            monthLabel: Number.isFinite(monthIndex) && monthIndex >= 1 && monthIndex <= 12
                ? nepaliMonthNames[monthIndex - 1]
                : 'Unknown'
        };
    }

    const convertedValue = toNepaliDate(record?.createdAt);
    const convertedMatch = String(convertedValue || '').trim().match(/(\d{4})[/-](\d{1,2})/);
    if (convertedMatch) {
        const monthIndex = Number.parseInt(convertedMatch[2], 10);
        return {
            year: convertedMatch[1],
            monthIndex: Number.isFinite(monthIndex) ? monthIndex : null,
            monthLabel: Number.isFinite(monthIndex) && monthIndex >= 1 && monthIndex <= 12
                ? nepaliMonthNames[monthIndex - 1]
                : 'Unknown'
        };
    }

    return { year: '', monthIndex: null, monthLabel: 'Unknown' };
};

const normalizeDiagnosisLabel = (value) => {
    const normalized = String(value || '').trim();
    return normalized || 'Unspecified';
};

const buildDiagnosisSummary = (records) => {
    const monthBuckets = new Map();

    records.forEach((record) => {
        const { year, monthIndex, monthLabel } = getNepaliMonthInfo(record);
        const bucketKey = `${year || ''}-${monthIndex || 'unknown'}`;
        if (!monthBuckets.has(bucketKey)) {
            monthBuckets.set(bucketKey, {
                year,
                monthIndex,
                monthLabel,
                totalCases: 0,
                diagnoses: new Map()
            });
        }

        const bucket = monthBuckets.get(bucketKey);
        bucket.totalCases += 1;
        const diagnosis = normalizeDiagnosisLabel(record?.diagnosis);
        bucket.diagnoses.set(diagnosis, (bucket.diagnoses.get(diagnosis) || 0) + 1);
    });

    return Array.from(monthBuckets.values())
        .map((bucket) => ({
            ...bucket,
            diagnoses: Array.from(bucket.diagnoses.entries())
                .sort(([leftName], [rightName]) => naturalSort(leftName, rightName))
                .map(([name, count]) => ({ name, count }))
        }))
        .sort((left, right) => {
            const leftYear = Number(left.year || 0);
            const rightYear = Number(right.year || 0);
            if (leftYear !== rightYear) {
                return leftYear - rightYear;
            }
            if (left.monthIndex === null || right.monthIndex === null) {
                return (left.monthIndex === null ? 1 : 0) - (right.monthIndex === null ? 1 : 0);
            }
            return left.monthIndex - right.monthIndex;
        });
};

const toNepaliDate = (value) => {
    if (!value) {
        return '';
    }

    try {
        return String(bs.ADToBS(value) || '').trim();
    } catch (error) {
        return '';
    }
};

const parseBmiValue = (value) => {
    const bmi = Number.parseFloat(String(value || '').trim());
    return Number.isFinite(bmi) ? bmi : null;
};

const getBmiCategory = (value) => {
    const bmi = parseBmiValue(value);
    if (bmi === null) {
        return null;
    }

    if (bmi < 18.5) {
        return 'Underweight';
    }

    if (bmi < 25) {
        return 'Normal';
    }

    if (bmi < 30) {
        return 'Overweight';
    }

    return 'Obese';
};

const groupStudentOptions = (students) => {
    const classMap = new Map();
    const classOrderByName = new Map();

    for (const student of students) {
        const className = String(student.studentClass || '').trim();
        const sectionName = String(student.section || '').trim();
        if (!className || !sectionName) {
            continue;
        }

        const normalizedClassName = className.toLowerCase();
        const classOrder = Number(student.classorder);
        if (Number.isFinite(classOrder) &&
            (!classOrderByName.has(normalizedClassName) || classOrder < classOrderByName.get(normalizedClassName))) {
            classOrderByName.set(normalizedClassName, classOrder);
        }

        if (!classMap.has(className)) {
          classMap.set(className, new Set());
        }
        classMap.get(className).add(sectionName);
    }

    return [...classMap.entries()]
        .sort(([a], [b]) => {
            const orderA = classOrderByName.get(a.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
            const orderB = classOrderByName.get(b.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
            return orderA - orderB || a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
        })
        .map(([className, sectionSet]) => ({
            className,
            sections: [...sectionSet].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
        }));
};

exports.showHealthRecordForm = async (req, res) => {
    try {
        const todayAd = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kathmandu',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(new Date());
        res.render('nurse/healthrecordform', {
            todayAd,
            todayBs: String(bs.ADToBS(todayAd) || '').trim()
        });
    } catch (error) {
        console.error('Error rendering health record form:', error);
        res.status(500).send('Internal Server Error');
    }
};

exports.showMedicineForm = async (req, res) => {
    try {
        res.render('nurse/medicine');
    } catch (error) {
        console.error('Error rendering medicine form:', error);
        res.status(500).send('Internal Server Error');
    }
};

exports.getMedicineNames = async (req, res) => {
    try {
        const medicines = await Medicine.find()
            .sort({ createdAt: -1 })
            .lean();

        res.status(200).json(medicines);
    } catch (error) {
        console.error('Error fetching medicine names:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.saveMedicineName = async (req, res) => {
    try {
        const medicineName = String(req.body.medicineName || '').trim();

        if (!medicineName) {
            return res.status(400).json({ message: 'Medicine name is required' });
        }

        const medicine = new Medicine({
            medicineName
        });

        await medicine.save();

        res.status(201).json({
            message: 'Medicine saved successfully',
            medicine
        });
    } catch (error) {
        console.error('Error saving medicine name:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.updateMedicineName = async (req, res) => {
    try {
        const medicineId = String(req.params.id || '').trim();
        const medicineName = String(req.body.medicineName || '').trim();

        if (!medicineId) {
            return res.status(400).json({ message: 'Medicine id is required' });
        }

        if (!medicineName) {
            return res.status(400).json({ message: 'Medicine name is required' });
        }

        const medicine = await Medicine.findByIdAndUpdate(
            medicineId,
            { medicineName },
            { new: true, runValidators: true }
        );

        if (!medicine) {
            return res.status(404).json({ message: 'Medicine not found' });
        }

        res.status(200).json({
            message: 'Medicine updated successfully',
            medicine
        });
    } catch (error) {
        console.error('Error updating medicine name:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.deleteMedicineName = async (req, res) => {
    try {
        const medicineId = String(req.params.id || '').trim();

        if (!medicineId) {
            return res.status(400).json({ message: 'Medicine id is required' });
        }

        const medicine = await Medicine.findByIdAndDelete(medicineId);

        if (!medicine) {
            return res.status(404).json({ message: 'Medicine not found' });
        }

        res.status(200).json({ message: 'Medicine deleted successfully' });
    } catch (error) {
        console.error('Error deleting medicine name:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.showMedicineDistributedRecordForm = async (req, res) => {
    try {
        res.render('nurse/medicinedistributedrecord', {
            todayNepaliDate: String(bs.ADToBS(new Date()) || '').trim().slice(0, 10)
        });
    } catch (error) {
        console.error('Error rendering medicine distribution form:', error);
        res.status(500).send('Internal Server Error');
    }
};

exports.showPadRecordForm = async (req, res) => {
    try {
        res.render('nurse/padrecord');
    } catch (error) {
        console.error('Error rendering pad record form:', error);
        res.status(500).send('Internal Server Error');
    }
};

exports.showHealthAnalytics = async (req, res) => {
    try {
        const students = await StudentRecord.find({ bmi: { $nin: [null, ''] } })
            .select('name studentClass section roll bmi numberofmobile fatherContact motherContact otherguardianContact')
            .lean();

        const classOrderRows = await ClassList.find({})
            .select('studentClass classorder')
            .lean();
        const classOrderByName = new Map();
        for (const classRow of classOrderRows) {
            const className = String(classRow.studentClass || '').trim().toLowerCase();
            const classOrder = Number(classRow.classorder);
            if (!className || !Number.isFinite(classOrder)) {
                continue;
            }
            if (!classOrderByName.has(className) || classOrder < classOrderByName.get(className)) {
                classOrderByName.set(className, classOrder);
            }
        }

        const healthRecords = await HealthRecord.find({})
            .select('diagnosis createdAt nepaliDate')
            .sort({ createdAt: -1 })
            .lean();

        const groups = {
            Underweight: [],
            Normal: [],
            Overweight: [],
            Obese: []
        };

        for (const student of students) {
            const category = getBmiCategory(student.bmi);
            if (!category) {
                continue;
            }

            groups[category].push({
                name: student.name || '-',
                studentClass: student.studentClass || '-',
                section: student.section || '-',
                roll: student.roll || '-',
                contactNumber: student.numberofmobile || student.fatherContact || student.motherContact || student.otherguardianContact || '',
                bmi: parseBmiValue(student.bmi) !== null ? parseBmiValue(student.bmi).toFixed(2) : String(student.bmi || '-')
            });
        }

        const orderedGroups = [
            { key: 'Underweight', label: 'Underweight', color: 'blue' },
            { key: 'Normal', label: 'Normal', color: 'green' },
            { key: 'Overweight', label: 'Overweight', color: 'orange' },
            { key: 'Obese', label: 'Obese', color: 'red' }
        ].map((group) => {
            const classGroups = new Map();

            for (const student of groups[group.key]) {
                const classSectionKey = JSON.stringify([student.studentClass, student.section]);
                if (!classGroups.has(classSectionKey)) {
                    classGroups.set(classSectionKey, {
                        studentClass: student.studentClass,
                        section: student.section,
                        students: []
                    });
                }
                classGroups.get(classSectionKey).students.push(student);
            }

            const sortedClassGroups = [...classGroups.values()]
                .sort((left, right) => {
                    const leftOrder = classOrderByName.get(left.studentClass.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
                    const rightOrder = classOrderByName.get(right.studentClass.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
                    return leftOrder - rightOrder || naturalSort(left.studentClass, right.studentClass) || naturalSort(left.section, right.section);
                })
                .map((classGroup) => ({
                    ...classGroup,
                    students: classGroup.students.sort((left, right) => naturalSort(left.name, right.name))
                }));

            return {
                ...group,
                count: groups[group.key].length,
                classGroups: sortedClassGroups
            };
        });

        const diagnosisSummary = buildDiagnosisSummary(healthRecords);

        res.render('nurse/healthanalytics', {
            bmiGroups: orderedGroups,
            totalWithBmi: students.length,
            diagnosisSummary
        });
    } catch (error) {
        console.error('Error rendering health analytics:', error);
        res.status(500).send('Internal Server Error');
    }
};

exports.getMedicineDistributionOptions = async (req, res) => {
    try {
        const classRows = await ClassList.find({})
            .select('studentClass section classorder')
            .lean();

        const medicines = await Medicine.find({})
            .select('_id medicineName')
            .sort({ createdAt: -1 })
            .lean();

        res.status(200).json({
            groups: groupStudentOptions(classRows),
            medicines
        });
    } catch (error) {
        console.error('Error loading medicine distribution options:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

const parseDistributionDate = (value) => {
    const nepaliDateString = String(value || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nepaliDateString)) {
        return null;
    }

    const dateString = String(bs.BSToAD(nepaliDateString) || '').trim().slice(0, 10);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
    if (!match) {
        return null;
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return null;
    }

    return date;
};

exports.getMedicineDistributionStudents = async (req, res) => {
    try {
        const medicineId = String(req.query.medicineId || '').trim();
        const studentClass = String(req.query.studentClass || '').trim();
        const section = String(req.query.section || '').trim();
        const gender = String(req.query.gender || 'all').trim().toLowerCase();
        const distributionDate = parseDistributionDate(req.query.distributionDate);

        if (!medicineId) {
            return res.status(400).json({ message: 'Medicine is required' });
        }

        if (!distributionDate) {
            return res.status(400).json({ message: 'A valid Nepali distribution date is required' });
        }

        if (!studentClass || !section) {
            return res.status(400).json({ message: 'Class and section are required' });
        }

        const studentFilter = { studentClass, section };
        if (gender && gender !== 'all') {
            studentFilter.gender = { $regex: `^${gender}$`, $options: 'i' };
        }

        const students = await StudentRecord.find(studentFilter)
            .sort({ roll: 1, name: 1 })
            .lean();

        const studentIds = students.map((student) => student._id);
        const distributionRecords = studentIds.length > 0
            ? await MedicineDistribution.find({
                medicineId,
                studentId: { $in: studentIds },
                $or: [
                    { distributionDate },
                    { distributionDate: null }
                ]
            }).lean()
            : [];

        const distributionMap = new Map();
        const legacyDistributionMap = new Map();
        distributionRecords.forEach((record) => {
            const studentId = String(record.studentId);
            if (record.distributionDate) {
                distributionMap.set(studentId, record);
            } else {
                legacyDistributionMap.set(studentId, record);
            }
        });

        const rows = students.map((student) => {
            const studentId = String(student._id);
            const existing = distributionMap.get(studentId);
            const legacyRecord = legacyDistributionMap.get(studentId);
            return {
                id: studentId,
                reg: student.reg || '',
                roll: student.roll || '',
                name: student.name || '',
                gender: student.gender || '',
                studentClass: student.studentClass || '',
                section: student.section || '',
                taken: Boolean(existing && existing.taken),
                recordId: existing ? String(existing._id) : '',
                recordDateLabel: existing ? req.query.distributionDate : (legacyRecord ? 'Unknown' : '-')
            };
        });

        const takenStudents = rows
            .filter((row) => row.taken)
            .map((row) => ({
                id: row.id,
                roll: row.roll,
                name: row.name,
                gender: row.gender
            }));

        res.status(200).json({
            rows,
            distributionDate: req.query.distributionDate,
            summary: {
                totalStudents: rows.length,
                takenCount: takenStudents.length,
                takenStudents
            }
        });
    } catch (error) {
        console.error('Error loading medicine distribution students:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.saveMedicineDistributionRecords = async (req, res) => {
    try {
        const medicineId = String(req.body.medicineId || '').trim();
        const medicineNameInput = String(req.body.medicineName || '').trim();
        const distributionDateInput = String(req.body.distributionDate || '').trim();
        const distributionDate = parseDistributionDate(distributionDateInput);
        const entries = Array.isArray(req.body.entries) ? req.body.entries : [];

        if (!medicineId) {
            return res.status(400).json({ message: 'Medicine is required' });
        }

        if (!distributionDate) {
            return res.status(400).json({ message: 'A valid Nepali distribution date is required' });
        }

        if (!entries.length) {
            return res.status(400).json({ message: 'No student records to save' });
        }

        const medicine = await Medicine.findById(medicineId).lean();
        const resolvedMedicineName = String((medicine && medicine.medicineName) || medicineNameInput || '').trim();
        if (!resolvedMedicineName) {
            return res.status(400).json({ message: 'Medicine name is required' });
        }

        const savedRecords = [];

        for (const entry of entries) {
            const studentId = String(entry.id || '').trim();
            if (!studentId) {
                continue;
            }

            const student = await StudentRecord.findById(studentId).lean();
            if (!student) {
                continue;
            }

            const taken = Boolean(entry.taken);
            const updatedRecord = await MedicineDistribution.findOneAndUpdate(
                { medicineId, studentId, distributionDate },
                {
                    medicineId,
                    medicineName: resolvedMedicineName,
                    studentId,
                    distributionDate,
                    reg: student.reg || '',
                    roll: student.roll || '',
                    name: student.name || '',
                    gender: student.gender || '',
                    studentClass: student.studentClass || '',
                    section: student.section || '',
                    taken,
                    takenAt: taken ? new Date() : null
                },
                {
                    new: true,
                    upsert: true,
                    runValidators: true,
                    setDefaultsOnInsert: true
                }
            ).lean();

            if (updatedRecord) {
                savedRecords.push(updatedRecord);
            }
        }

        const takenRecords = savedRecords.filter((record) => record.taken);

        res.status(200).json({
            message: 'Medicine distribution saved successfully',
            summary: {
                totalStudents: savedRecords.length,
                takenCount: takenRecords.length,
                takenStudents: takenRecords.map((record) => ({
                    id: String(record.studentId || ''),
                    roll: record.roll || '',
                    name: record.name || '',
                    gender: record.gender || ''
                }))
            }
        });
    } catch (error) {
        console.error('Error saving medicine distribution records:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.createHealthRecord = async (req, res) => {
    try {
        console.log('Health record save request received:', {
            bodyKeys: Object.keys(req.body || {}),
            reg: req.body && req.body.reg ? req.body.reg : '',
            name: req.body && req.body.name ? req.body.name : '',
            studentClass: req.body && req.body.studentClass ? req.body.studentClass : '',
            section: req.body && req.body.section ? req.body.section : '',
            roll: req.body && req.body.roll ? req.body.roll : ''
        });

        const {
            reg,
            name,
            studentClass,
            section,
            roll,
            fatherName,
            address,
            diagnosis,
            treatment,
            remarks,
            referNote
        } = req.body;

        const trimmedReferNote = String(referNote || '').trim();
        const referred = Boolean(trimmedReferNote);

        if (!reg || !name || !diagnosis || !treatment) {
            console.log('Health record validation failed:', {
                hasReg: Boolean(reg),
                hasName: Boolean(name),
                hasDiagnosis: Boolean(diagnosis),
                hasTreatment: Boolean(treatment)
            });
        }

        const createdAt = new Date();
        let nepaliDate = '';
        try {
            nepaliDate = String(bs.ADToBS(createdAt) || '').trim();
        } catch (error) {
            nepaliDate = '';
        }

        const healthRecord = new HealthRecord({
            reg,
            name,
            studentClass,
            section,
            roll,
            fatherName,
            address,
            createdAt,
            nepaliDate,
            diagnosis,
            treatment,
            remarks,
            referred,
            referNote: trimmedReferNote
        });
        console.log('Saving health record document...');
        const savedHealthRecord = await healthRecord.save();
        console.log('Health record saved to:', {
            database: mongoose.connection.db ? mongoose.connection.db.databaseName : '',
            collection: HealthRecord.collection ? HealthRecord.collection.name : '',
            id: savedHealthRecord && savedHealthRecord._id ? String(savedHealthRecord._id) : ''
        });
        
       return res.status(201).json({
    success: true,
    message: 'Health record saved'
});
    } catch (error) {
        console.error('Error creating health record:', error && error.stack ? error.stack : error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.savePadRecord = async (req, res) => {
    try {
        const studentId = String(req.body.studentId || '').trim();
        const quantityValue = Number(req.body.quantity);

        if (!studentId) {
            return res.status(400).json({ message: 'Select a student from the suggestions first' });
        }

        if (!Number.isFinite(quantityValue) || quantityValue <= 0) {
            return res.status(400).json({ message: 'Quantity is required' });
        }

        const student = await StudentRecord.findById(studentId).lean();
        if (!student) {
            return res.status(404).json({ message: 'Student not found' });
        }

        const padRecord = new PadDistribution({
            studentId: student._id,
            reg: student.reg || '',
            name: student.name || '',
            studentClass: student.studentClass || '',
            section: student.section || '',
            roll: student.roll || '',
            quantity: quantityValue,
            createdAt: new Date()
        });

        const savedPadRecord = await padRecord.save();
        console.log('Pad record saved to:', {
            database: mongoose.connection.db ? mongoose.connection.db.databaseName : '',
            collection: PadDistribution.collection ? PadDistribution.collection.name : '',
            id: savedPadRecord && savedPadRecord._id ? String(savedPadRecord._id) : ''
        });

        res.status(201).json({ message: 'Pad record created successfully', padRecord: savedPadRecord });
    } catch (error) {
        console.error('Error creating pad record:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.getPadRecordsFiltered = async (req, res) => {
    try {
        const range = String(req.query.range || 'today').trim();
        const dateQuery = String(req.query.date || '').trim();

        const now = new Date();
        let startDate;
        let endDate;

        if (dateQuery) {
            const dayRange = getDayRange(dateQuery);
            if (!dayRange) {
                return res.status(400).json({ message: 'Invalid date' });
            }
            startDate = dayRange.start;
            endDate = dayRange.end;
        } else if (range === 'today') {
            const dayRange = getDayRange(now);
            startDate = dayRange.start;
            endDate = dayRange.end;
        } else if (range === 'last7') {
            const todayKey = getKathmanduDateKey(now);
            endDate = getDayRange(shiftCalendarDate(todayKey, 1)).start;
            startDate = getDayRange(shiftCalendarDate(todayKey, -6)).start;
        } else if (range === 'lastMonth') {
            const monthRange = getKathmanduMonthRange(now, -1);
            startDate = monthRange.start;
            endDate = monthRange.end;
        } else if (range === 'thisYear') {
            const year = Number(getKathmanduDateKey(now).slice(0, 4));
            startDate = getDayRange(`${year}-01-01`).start;
            endDate = getDayRange(`${year + 1}-01-01`).start;
        } else {
            startDate = null;
            endDate = null;
        }

        const filter = (startDate && endDate)
            ? {
                createdAt: {
                    $gte: startDate,
                    $lt: endDate
                }
            }
            : {};

        const records = await PadDistribution.find(filter)
            .sort({ createdAt: -1 })
            .lean();

        res.status(200).json(records);
    } catch (error) {
        console.error('Error fetching filtered pad records:', error);
        res.status(500).json({ message: error && error.message ? error.message : 'Internal server error' });
    }
};

exports.getHealthRecords = async (req, res) => {
    try {
        const healthRecords = await HealthRecord.find();
        res.status(200).json(healthRecords);
    } catch (error) {
        console.error('Error fetching health records:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

const getKathmanduDateKey = (value = new Date()) => {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const [year, month, day] = value.split('-').map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
            ? value
            : '';
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kathmandu',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
    return `${values.year}-${values.month}-${values.day}`;
};

const shiftCalendarDate = (dateKey, offsetDays) => {
    const [year, month, day] = dateKey.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + offsetDays));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
};

const getDayRange = (dateValue = new Date()) => {
    const dateKey = getKathmanduDateKey(dateValue);
    if (!dateKey) return null;
    const [year, month, day] = dateKey.split('-').map(Number);
    const start = new Date(Date.UTC(year, month - 1, day) - 5 * 60 * 60 * 1000 - 45 * 60 * 1000);
    return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
};

const getKathmanduMonthRange = (dateValue = new Date(), monthOffset = 0) => {
    const dateKey = getKathmanduDateKey(dateValue);
    if (!dateKey) return null;
    const [year, month] = dateKey.split('-').map(Number);
    const monthStart = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
    const nextMonthStart = new Date(Date.UTC(year, month + monthOffset, 1));
    const startKey = `${monthStart.getUTCFullYear()}-${String(monthStart.getUTCMonth() + 1).padStart(2, '0')}-01`;
    const endKey = `${nextMonthStart.getUTCFullYear()}-${String(nextMonthStart.getUTCMonth() + 1).padStart(2, '0')}-01`;
    return { start: getDayRange(startKey).start, end: getDayRange(endKey).start };
};

const sanitizePhone = (value) => String(value || '').replace(/[^\d+]/g, '');
exports.getHealthRecordsFiltered = async (req, res) => {
    try {
        const range = String(req.query.range || 'all').trim();
        const dateQuery = String(req.query.date || '').trim();

        const now = new Date();
        let startDate;
        let endDate;
        if (dateQuery) {
            const dayRange = getDayRange(dateQuery);
            if (!dayRange) {
                return res.status(400).json({ message: 'Invalid date' });
            }
            startDate = dayRange.start;
            endDate = dayRange.end;
        } else if (range === 'last7') {
            const todayKey = getKathmanduDateKey(now);
            endDate = getDayRange(shiftCalendarDate(todayKey, 1)).start;
            startDate = getDayRange(shiftCalendarDate(todayKey, -6)).start;
        } else if (range === 'lastMonth') {
            const monthRange = getKathmanduMonthRange(now, -1);
            startDate = monthRange.start;
            endDate = monthRange.end;
        } else if (range === 'thisYear') {
            const year = Number(getKathmanduDateKey(now).slice(0, 4));
            startDate = getDayRange(`${year}-01-01`).start;
            endDate = getDayRange(`${year + 1}-01-01`).start;
        } else if (range === 'all') {
            startDate = null;
            endDate = null;
        } else {
            const dayRange = getDayRange(now);
            startDate = dayRange.start;
            endDate = dayRange.end;
        }

        const filter = (startDate && endDate)
            ? {
                createdAt: {
                    $gte: startDate,
                    $lt: endDate
                }
            }
            : {};

        const records = await HealthRecord.find(filter)
            .sort({ createdAt: -1 })
            .lean();

        const regs = [...new Set(records.map((item) => String(item.reg || '')).filter(Boolean))];
        let students = [];

        try {
            students = regs.length > 0
                ? await StudentRecord.find({ reg: { $in: regs } })
                    .select('reg numberofmobile fatherContact motherContact otherguardianContact')
                    .lean()
                : [];
        } catch (lookupError) {
            console.error('Health records contact lookup failed:', lookupError);
            students = [];
        }

        const contactMap = new Map(
            students.map((student) => {
                const contact = student.numberofmobile || student.fatherContact || student.motherContact || student.otherguardianContact || '';
                return [String(student.reg || ''), String(contact || '')];
            })
        );

        const responseData = records.map((record) => {
            const contact = contactMap.get(String(record.reg || '')) || '';
            const nepaliDate = String(record.nepaliDate || '').trim() || toNepaliDate(record.createdAt);
            return {
                ...record,
                nepaliDate,
                contact,
                dialNumber: sanitizePhone(contact)
            };
        });

        res.status(200).json(responseData);
    } catch (error) {
        console.error('Error fetching filtered health records:', error);
        res.status(500).json({ message: error && error.message ? error.message : 'Internal server error' });
    }
};

exports.searchStudents = async (req, res) => {
    try {
        const query = String(req.query.q || '').trim();
        if (query.length < 2) {
            return res.status(200).json([]);
        }

        const results = await StudentRecord.find({
            name: { $regex: query, $options: 'i' }
        })
            .select('_id reg name studentClass section roll fatherName address')
            .limit(10)
            .lean();

        res.status(200).json(results);
    } catch (error) {
        console.error('Error searching students:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.showBmiForm = async (req, res) => {
    try {
        await backfillStudentBmis();
        res.render('nurse/bmi');
    } catch (error) {
        console.error('Error rendering BMI form:', error);
        res.status(500).send('Internal Server Error');
    }
};

exports.getBmiFilterOptions = async (req, res) => {
    try {
        const classRows = await ClassList.find({})
            .select('studentClass section')
            .lean();

        const marksheetSetups = await MarksheetSetup.find({})
            .select('academicYear')
            .sort({ _id: -1 })
            .lean();

        const setupYears = marksheetSetups
            .map((setup) => String(setup.academicYear || '').trim())
            .filter(Boolean);

        const currentAcademicYear = setupYears.length ? setupYears[0] : '';

        const yearRows = await StudentRecord.aggregate([
            {
                $match: {
                    registrationDate: { $type: 'date' }
                }
            },
            {
                $project: {
                    academicYear: { $year: '$registrationDate' }
                }
            },
            {
                $group: {
                    _id: '$academicYear'
                }
            },
            {
                $sort: {
                    _id: -1
                }
            }
        ]);

        const registrationYears = yearRows.map((item) => item._id).filter(Boolean).map(String);
        let academicYears = Array.from(new Set([...setupYears, ...registrationYears]));

        if (currentAcademicYear && !academicYears.includes(currentAcademicYear)) {
            academicYears.unshift(currentAcademicYear);
        }

        const groupedMap = new Map();

        for (const row of classRows) {
            const className = String(row.studentClass || '').trim();
            const sectionName = String(row.section || '').trim();
            if (!className || !sectionName) {
                continue;
            }

            if (!groupedMap.has(className)) {
                groupedMap.set(className, new Set());
            }
            groupedMap.get(className).add(sectionName);
        }

        const grouped = [...groupedMap.entries()]
            .sort(([left], [right]) => naturalSort(left, right))
            .map(([className, sectionSet]) => ({
                className,
                sections: [...sectionSet].sort(naturalSort)
            }));

        res.status(200).json({
            groups: grouped,
            academicYears,
            currentAcademicYear
        });
    } catch (error) {
        console.error('Error loading BMI filter options:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.getBmiStudents = async (req, res) => {
    try {
        const studentClass = String(req.query.studentClass || '').trim();
        const section = String(req.query.section || '').trim();
        const academicYear = String(req.query.academicYear || '').trim();

        if (!studentClass || !section) {
            return res.status(400).json({ message: 'Class and section are required' });
        }

        const filter = {
            studentClass,
            section
        };

        // Academic year is used for saving context only; do not filter student list.

        const students = await StudentRecord.find(filter)
            .sort({ roll: 1, name: 1 })
            .lean();

        const rows = students.map((student) => {
            const heightCm = resolveHeightCm(student);
            const bmiValue = student.bmi || getBmiValue(heightCm, student.weight);
            return {
                id: String(student._id),
                reg: student.reg || '',
                roll: student.roll || '',
                name: student.name || '',
                gender: student.gender || '',
                dob: student.dob || '',
                age: student.age || calculateAgeFromDob(student.dob),
                heightFeet: student.heightFeet || '',
                heightInch: student.heightInch !== undefined && student.heightInch !== null && student.heightInch !== ''
                    ? student.heightInch
                    : (heightCm !== null ? heightCm : ''),
                weight: student.weight || '',
                muaq: student.muaq || '',
                bmi: bmiValue
            };
        });

        res.status(200).json({ rows });
    } catch (error) {
        console.error('Error loading BMI students:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.saveBmiRows = async (req, res) => {
    try {
        const entries = Array.isArray(req.body.entries) ? req.body.entries : [];
        if (!entries.length) {
            return res.status(400).json({ message: 'No BMI rows to save' });
        }

        const updates = [];

        for (const entry of entries) {
            const studentId = String(entry.id || '').trim();
            if (!studentId) {
                continue;
            }

            const heightFeet = normalizeNumber(entry.heightFeet);
            const heightInch = normalizeNumber(entry.heightInch);
            const heightCm = resolveHeightCmFromInputs(heightFeet, heightInch);
            const weight = String(entry.weight || '').trim();
            const muaq = String(entry.muaq || '').trim();
            const bmi = String(entry.bmi || getBmiValue(heightCm, weight) || '').trim();

            const student = await StudentRecord.findById(studentId);
            if (!student) {
                continue;
            }

            student.heightFeet = heightFeet !== null ? heightFeet : null;
            student.heightInch = heightInch !== null ? heightInch : null;
            student.heightCm = heightCm;
            student.height = heightCm !== null ? `${heightCm} cm` : student.height;
            student.weight = weight;
            student.muaq = muaq;
            student.bmi = bmi;
            student.age = calculateAgeFromDob(student.dob) || student.age;
            await student.save();

            updates.push({
                id: String(student._id),
                bmi: student.bmi,
                age: student.age
            });
        }

        res.status(200).json({ message: 'BMI data saved successfully', updates });
    } catch (error) {
        console.error('Error saving BMI rows:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.showBpRecordForm = async (req, res) => {
    try {
        const initialStatus = String(req.query.uploaded || '').trim() ? 'Staff list uploaded.' : '';
        res.render('nurse/bprecord', { initialStatus });
    } catch (error) {
        console.error('Error rendering BP record form:', error);
        res.status(500).send('Internal Server Error');
    }
};

exports.uploadStaffCsv = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).send('Please upload a CSV file');
        }

        const csvFilePath = req.file.path;
        const rows = await csv({ delimiter: [',', '\t', ';'] }).fromFile(csvFilePath);

        const staffNames = new Set();
        rows.forEach((row) => {
            const name = extractStaffName(row);
            if (name) {
                staffNames.add(name);
            }
        });

        if (!staffNames.size) {
            fs.unlinkSync(csvFilePath);
            return res.status(400).send('No staff names found in the CSV file');
        }

        const operations = [...staffNames].map((staffName) => ({
            updateOne: {
                filter: { staffName },
                update: { $setOnInsert: { staffName } },
                upsert: true
            }
        }));

        await Staff.bulkWrite(operations);
        fs.unlinkSync(csvFilePath);

        return res.redirect('/healthrecord/bp/add?uploaded=1');
    } catch (error) {
        console.error('Error uploading staff CSV:', error);
        res.status(500).send('Internal Server Error');
    }
};

exports.getStaffList = async (req, res) => {
    try {
        const staffRows = await Staff.find({})
            .sort({ staffName: 1 })
            .lean();

        const rows = staffRows.map((staff) => ({
            id: String(staff._id),
            staffName: staff.staffName || '',
            bloodPressure: staff.bloodPressure || ''
        }));

        res.status(200).json({ rows });
    } catch (error) {
        console.error('Error loading staff list:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.saveBpRows = async (req, res) => {
    try {
        const entries = Array.isArray(req.body.entries) ? req.body.entries : [];
        if (!entries.length) {
            return res.status(400).json({ message: 'No BP rows to save' });
        }

        const operations = entries
            .map((entry) => {
                const staffId = String(entry.id || '').trim();
                if (!staffId) {
                    return null;
                }
                return {
                    updateOne: {
                        filter: { _id: staffId },
                        update: { $set: { bloodPressure: String(entry.bloodPressure || '').trim() } }
                    }
                };
            })
            .filter(Boolean);

        if (!operations.length) {
            return res.status(400).json({ message: 'No valid staff ids found' });
        }

        await Staff.bulkWrite(operations);

        res.status(200).json({ message: 'Blood pressure saved successfully' });
    } catch (error) {
        console.error('Error saving BP rows:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
};

exports.updateHealthRecordReferral = async (req, res) => {
    try {
        const recordId = String(req.body.id || '').trim();
        const referNote = String(req.body.referNote || '').trim();
        const referred = String(req.body.referred || '').toLowerCase() === 'true';

        if (!recordId) {
            return res.status(400).json({ success: false, message: 'Record id is required' });
        }

        const updated = await HealthRecord.findByIdAndUpdate(
            recordId,
            {
                $set: {
                    referred: referred || Boolean(referNote),
                    referNote
                }
            },
            { new: true }
        ).lean();

        if (!updated) {
            return res.status(404).json({ success: false, message: 'Record not found' });
        }

        res.status(200).json({ success: true, record: updated });
    } catch (error) {
        console.error('Error updating referral:', error);
        res.status(500).json({ success: false, message: 'Internal server error' });
    }
};