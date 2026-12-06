import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { buildReviewTypedData, listReviews, submitReview } from '../../app/reviews.js';
import { mapError } from './system.js';

const TypedQuery = z.object({ action: z.enum(['approve', 'cancel']) });
const SubmitBody = z.object({ action: z.enum(['approve', 'cancel']), signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/) });

export async function reviewRoutes(app: FastifyInstance) {
  app.get('/reviews', async (req, reply) => {
    try {
      const q = z.object({ status: z.enum(['PENDING', 'APPROVED', 'CANCELLED']).optional() }).parse(req.query);
      return { reviews: await listReviews(q.status) };
    } catch (e) {
      return mapError(reply, e);
    }
  });

  app.get('/reviews/:txId/typed-data', async (req, reply) => {
    try {
      const { txId } = z.object({ txId: z.string() }).parse(req.params);
      const { action } = TypedQuery.parse(req.query);
      const typedData = await buildReviewTypedData(txId, action);
      return typedData;
    } catch (e) {
      return mapError(reply, e);
    }
  });

  app.post('/reviews/:txId/submit', async (req, reply) => {
    try {
      const { txId } = z.object({ txId: z.string() }).parse(req.params);
      const body = SubmitBody.parse(req.body);
      const result = await submitReview(txId, body.action, body.signature as `0x${string}`);
      return result;
    } catch (e) {
      return mapError(reply, e);
    }
  });
}
