import { Request, Response } from 'express';
import { DeviceBindingService } from '../services/crypto.service';

/**
 * GET /api/device/status
 * Query params: studentRegisterNo (optional if JWT authenticated), deviceInstallationId, deviceBindingId
 */
export const getDeviceStatus = (req: Request, res: Response) => {
  try {
    const studentRegisterNo =
      (req.query.studentRegisterNo as string) ||
      (req.query.studentId as string) ||
      req.user?.studentId ||
      req.user?.username ||
      '';
    const deviceInstallationId = req.query.deviceInstallationId as string | undefined;
    const deviceBindingId = req.query.deviceBindingId as string | undefined;

    if (!studentRegisterNo) {
      return res.status(400).json({
        success: false,
        errorCode: 'MISSING_STUDENT_ID',
        message: 'studentRegisterNo is required.'
      });
    }

    const statusData = DeviceBindingService.getDeviceStatus(
      studentRegisterNo,
      deviceInstallationId,
      deviceBindingId
    );

    return res.json({
      success: true,
      ...statusData,
      data: statusData
    });
  } catch (err: any) {
    return res.status(err.status || 400).json({
      success: false,
      errorCode: err.errorCode || 'DEVICE_STATUS_ERROR',
      message: err.message || 'Failed to fetch device binding status.'
    });
  }
};

/**
 * POST /api/device/register
 */
export const registerDevice = (req: Request, res: Response) => {
  try {
    const {
      studentRegisterNo,
      studentId,
      deviceInstallationId,
      publicKey,
      keyAlgorithm,
      keyCurve,
      securityLevel,
      appVersion,
      deviceLabel,
      deviceModel,
      deviceManufacturer,
      androidVersion
    } = req.body;

    const effectiveRegNo =
      studentRegisterNo || studentId || req.user?.studentId || req.user?.username || '';

    if (!effectiveRegNo) {
      return res.status(400).json({
        success: false,
        errorCode: 'MISSING_STUDENT_ID',
        message: 'studentRegisterNo is required.'
      });
    }

    // If authenticated as a STUDENT, prevent registering a device for a different student's register number
    if (
      req.user &&
      req.user.role === 'STUDENT' &&
      req.user.username &&
      !DeviceBindingService.isSameStudent(req.user.username, String(effectiveRegNo))
    ) {
      return res.status(403).json({
        success: false,
        errorCode: 'ACCOUNT_MISMATCH',
        message: 'You can only register a device for your own logged-in student account.'
      });
    }

    const result = DeviceBindingService.registerDevice({
      studentRegisterNo: String(effectiveRegNo).trim(),
      deviceInstallationId,
      publicKey,
      keyAlgorithm,
      keyCurve,
      securityLevel,
      appVersion,
      deviceLabel,
      deviceModel,
      deviceManufacturer,
      androidVersion,
      ipAddress: req.ip
    });

    return res.status(200).json({
      success: true,
      ...result,
      data: result
    });
  } catch (err: any) {
    return res.status(err.status || 400).json({
      success: false,
      errorCode: err.errorCode || 'DEVICE_REGISTER_ERROR',
      message: err.message || 'Failed to register device.'
    });
  }
};

/**
 * POST /api/device/revoke
 */
export const revokeDevice = (req: Request, res: Response) => {
  try {
    const { studentRegisterNo, studentId, reason } = req.body;
    const targetRegNo = studentRegisterNo || studentId || '';

    if (!targetRegNo) {
      return res.status(400).json({
        success: false,
        errorCode: 'MISSING_STUDENT_ID',
        message: 'studentRegisterNo is required to revoke a device binding.'
      });
    }

    const revokedBy = req.user?.username || req.user?.userId || 'ADMIN001';
    const result = DeviceBindingService.revokeDevice(
      String(targetRegNo).trim(),
      revokedBy,
      reason || 'Admin revoked device binding',
      req.ip
    );

    return res.status(200).json({
      success: true,
      ...result,
      data: result
    });
  } catch (err: any) {
    return res.status(err.status || 400).json({
      success: false,
      errorCode: err.errorCode || 'DEVICE_REVOKE_ERROR',
      message: err.message || 'Failed to revoke device binding.'
    });
  }
};

/**
 * GET /api/device/list
 */
export const listDeviceBindings = (req: Request, res: Response) => {
  try {
    const classId = (req.query.classId as string) || 'class-ece-c';
    const bindings = DeviceBindingService.listDeviceBindings(classId);

    return res.status(200).json({
      success: true,
      count: bindings.length,
      data: bindings,
      bindings
    });
  } catch (err: any) {
    return res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Failed to list device bindings.'
    });
  }
};
