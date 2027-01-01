const express = require('express');
const homework = express.Router();
const homeworkController = require('../controller/homeworkcontroller/homeworkcontroller');
const registerController = require('../controller/homeworkcontroller/homeworkregistercontroller');
const { verifytoken } = require('../middleware/auth');

homework.get('/', verifytoken, homeworkController.homeworkPage);
homework.post('/', verifytoken, homeworkController.uploadHomeworkImages, homeworkController.createHomework);
homework.get('/register', verifytoken, registerController.registerPage);
homework.get('/register/students', verifytoken, registerController.registerStudents);
homework.get('/register/date-info', verifytoken, registerController.registerDateInfo);
homework.post('/register', verifytoken, registerController.createRegisterEntry);
homework.get('/register/:id/edit', verifytoken, registerController.editRegisterPage);
homework.post('/register/:id/edit', verifytoken, registerController.updateRegisterEntry);
homework.post('/register/:id/delete', verifytoken, registerController.deleteRegisterEntry);
homework.post('/register/:id/verify', verifytoken, registerController.verifyRegisterEntry);
homework.get('/:id/edit', verifytoken, homeworkController.editHomeworkPage);
homework.post('/:id/edit', verifytoken, homeworkController.uploadHomeworkImages, homeworkController.updateHomework);
homework.post('/:id/delete', verifytoken, homeworkController.deleteHomework);

module.exports = homework;
