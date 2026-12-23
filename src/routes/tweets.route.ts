import { Router } from 'express'
import {
  createtweetController,
  getNewsfeedController,
  getTweetChirldrenController,
  getTweetController,
  HistoryPostController,
  reTweetController,
  unReTweetController
} from '~/controllers/tweets.controller'
import {
  audienceValidator,
  createtweetValidator,
  getTweetChildrenValidator,
  panigationValidator,
  retweetValidator,
  tweetIdvalidator
} from '~/middlewares/tweets.middleware'
import {
  accessTokenValidator,
  isUserLoggedInValidator,
  optionalAccessTokenValidator,
  verifyUserValidator
} from '~/middlewares/users.middlewares'
import { wrapRequestHandler } from '~/utils/handlers'

const tweetRoutes = Router()

tweetRoutes.post(
  '/retweet',
  accessTokenValidator,
  verifyUserValidator,
  retweetValidator,
  wrapRequestHandler(reTweetController)
)

tweetRoutes.delete('/retweet', accessTokenValidator, verifyUserValidator, wrapRequestHandler(unReTweetController))

/**
 * Description: get new feeds
 * path: /
 * method: GET
 * header :{Authorization: Bearer <access_token>}
 * Query:{limit:number, page:number}
 */

// tweetRoutes.get(
//   '/newsfeed',
//   isUserLoggedInValidator(accessTokenValidator),
//   panigationValidator,
//   verifyUserValidator,
//   wrapRequestHandler(getNewsfeedController)
// )
tweetRoutes.get(
  '/newsfeed',
  optionalAccessTokenValidator,
  panigationValidator,
  wrapRequestHandler(getNewsfeedController)
)

/**
 * Description: Lấy lịch sử danh sách bài đăng
 * path: /historyPost
 * method: GET
 */

tweetRoutes.get('/history-post', accessTokenValidator, verifyUserValidator, wrapRequestHandler(HistoryPostController))

/**
 * Description: post Tweet
 * path: /
 * method: POST
 * header :{Authorization: Bearer <access_token>}
 * body: TweetRequestBody
 */

tweetRoutes.post(
  '/',
  accessTokenValidator,
  verifyUserValidator,
  createtweetValidator,
  wrapRequestHandler(createtweetController)
)

/**
 * Description: get Tweet detail
 * path: /:tweet_id
 * method: GET
 * header ?:{Authorization: Bearer <access_token>}
 */

tweetRoutes.get(
  '/:tweet_id',
  tweetIdvalidator,
  isUserLoggedInValidator(accessTokenValidator),
  isUserLoggedInValidator(verifyUserValidator),
  wrapRequestHandler(tweetIdvalidator),
  audienceValidator,
  wrapRequestHandler(getTweetController)
)

/**
 * Description: get Tweet Children
 * path: /:tweet_id/children
 * method: GET
 * header ?:{Authorization: Bearer <access_token>}
 * Query:{limit:number, page:number, tweet_type:TweetType}
 */

tweetRoutes.get(
  '/:tweet_id/children',
  wrapRequestHandler(tweetIdvalidator),
  getTweetChildrenValidator,
  isUserLoggedInValidator(accessTokenValidator),
  isUserLoggedInValidator(verifyUserValidator),
  audienceValidator,
  wrapRequestHandler(getTweetChirldrenController)
)

export default tweetRoutes
