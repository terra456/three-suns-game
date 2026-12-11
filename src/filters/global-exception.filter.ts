import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    this.logger.error(
      {
        event: 'api.error',
        statusCode,
        method: request.method,
        errorType:
          exception instanceof HttpException
            ? 'HttpException'
            : exception instanceof Error
              ? 'Error'
              : 'UnknownError',
      },
      'HTTP request failed',
    );

    const body =
      exception instanceof HttpException
        ? exception.getResponse()
        : { statusCode, message: 'Internal server error' };

    response
      .status(statusCode)
      .json(typeof body === 'string' ? { statusCode, message: body } : body);
  }
}
